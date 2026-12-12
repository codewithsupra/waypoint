-- =============================================================================
-- 1. Align the schema with the app: waypoint_* names, nullable location,
--    slug trigger, spatial RPCs, private photo bucket
-- =============================================================================

alter table public.users  rename to waypoint_users;
alter table public.guides rename to waypoint_guides;
alter table public.places rename to waypoint_places;
alter table public.photos rename to waypoint_photos;

-- The app inserts a placeholder slug; the trigger generates the real one.
drop trigger if exists guides_generate_slug on public.waypoint_guides;
alter table public.waypoint_guides alter column slug drop default;

-- Places may exist before they are pinned.
alter table public.waypoint_places alter column location drop not null;

-- Slug function + spatial RPCs (bodies reference the renamed tables)
create or replace function public.generate_guide_slug()
returns trigger
language plpgsql
as $$
declare
  base_slug text;
  candidate text;
  suffix integer := 0;
begin
  base_slug := lower(regexp_replace(trim(new.title), '[^a-zA-Z0-9]+', '-', 'g'));
  base_slug := regexp_replace(base_slug, '(^-+|-+$)', '', 'g');

  if base_slug = '' then
    base_slug := 'guide';
  end if;

  candidate := base_slug;

  while exists (
    select 1
    from public.waypoint_guides
    where slug = candidate
  ) loop
    suffix := suffix + 1;
    candidate := base_slug || '-' || suffix;
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

create or replace function public.get_places_in_bounds(
  p_north double precision,
  p_south double precision,
  p_east double precision,
  p_west double precision,
  p_guide_id uuid default null
)
returns table (
  id uuid,
  guide_id uuid,
  name text,
  address text,
  notes text,
  rating smallint,
  category text,
  sort_order integer,
  latitude double precision,
  longitude double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with bounds as (
    select ST_MakeEnvelope(p_west, p_south, p_east, p_north, 4326)::extensions.geography as bbox
  )
  select
    p.id,
    p.guide_id,
    p.name,
    p.address,
    p.notes,
    p.rating,
    p.category,
    p.sort_order,
    ST_Y(p.location::geometry) as latitude,
    ST_X(p.location::geometry) as longitude
  from public.waypoint_places p
  cross join bounds b
  where p.location is not null
    and p.location && b.bbox
    and ST_Intersects(p.location, b.bbox)
    and (p_guide_id is null or p.guide_id = p_guide_id)
  order by p.sort_order, p.name;
$$;

create or replace function public.get_places_nearby(
  lat double precision,
  lng double precision,
  radius_meters double precision,
  guide_id uuid default null
)
returns table (
  id uuid,
  guide_id uuid,
  name text,
  address text,
  notes text,
  rating smallint,
  category text,
  sort_order integer,
  lat double precision,
  lng double precision,
  distance_meters double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with query_point as (
    select st_setsrid(st_makepoint(lng, lat), 4326)::geography as geom
  )
  select
    p.id,
    p.guide_id,
    p.name,
    p.address,
    p.notes,
    p.rating,
    p.category,
    p.sort_order,
    st_y(p.location::geometry) as lat,
    st_x(p.location::geometry) as lng,
    st_distance(p.location, query_point.geom) as distance_meters
  from public.waypoint_places p
  cross join query_point
  where p.location is not null
    and st_dwithin(p.location, query_point.geom, radius_meters)
    and (get_places_nearby.guide_id is null or p.guide_id = get_places_nearby.guide_id)
  order by distance_meters asc;
$$;

create or replace function public.get_places_by_guide_id(p_guide_id uuid)
returns table (
  id uuid,
  guide_id uuid,
  name text,
  address text,
  notes text,
  rating smallint,
  category text,
  sort_order integer,
  latitude double precision,
  longitude double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    p.id,
    p.guide_id,
    p.name,
    p.address,
    p.notes,
    p.rating,
    p.category,
    p.sort_order,
    ST_Y(p.location::geometry) as latitude,
    ST_X(p.location::geometry) as longitude
  from public.waypoint_places p
  where p.guide_id = p_guide_id
    and p.location is not null
  order by p.sort_order, p.name;
$$;

create trigger guides_set_slug
  before insert on public.waypoint_guides
  for each row execute function public.generate_guide_slug();

-- Private bucket for place + cover photos (served via signed URLs)
insert into storage.buckets (id, name, public)
values ('place-photos', 'place-photos', false)
on conflict (id) do nothing;

-- =============================================================================
-- 2. Social + collaboration: members, follows, saves, comments
-- =============================================================================

-- Co-authors of a guide. The guide owner is waypoint_guides.user_id.
create table public.waypoint_guide_members (
  guide_id   uuid not null references public.waypoint_guides (id) on delete cascade,
  user_id    uuid not null references public.waypoint_users (id) on delete cascade,
  role       text not null default 'editor' check (role in ('editor')),
  created_at timestamptz not null default now(),
  primary key (guide_id, user_id)
);

create table public.waypoint_follows (
  follower_id uuid not null references public.waypoint_users (id) on delete cascade,
  followee_id uuid not null references public.waypoint_users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create table public.waypoint_saves (
  user_id    uuid not null references public.waypoint_users (id) on delete cascade,
  guide_id   uuid not null references public.waypoint_guides (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, guide_id)
);

create table public.waypoint_comments (
  id         uuid primary key default gen_random_uuid(),
  guide_id   uuid not null references public.waypoint_guides (id) on delete cascade,
  user_id    uuid not null references public.waypoint_users (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index waypoint_guide_members_user_idx on public.waypoint_guide_members (user_id);
create index waypoint_follows_followee_idx   on public.waypoint_follows (followee_id);
create index waypoint_saves_guide_idx        on public.waypoint_saves (guide_id);
create index waypoint_comments_guide_idx     on public.waypoint_comments (guide_id, created_at);
create index waypoint_guides_public_created_idx
  on public.waypoint_guides (user_id, created_at desc) where is_public;

-- ---------------------------------------------------------------------------
-- RLS helpers. SECURITY DEFINER so policies on guides/places/members can
-- consult each other without recursing through RLS.
-- ---------------------------------------------------------------------------

create or replace function public.is_guide_owner(p_guide_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.waypoint_guides g
    where g.id = p_guide_id and g.user_id = auth.uid()
  );
$$;

create or replace function public.can_edit_guide(p_guide_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.waypoint_guides g
    where g.id = p_guide_id and g.user_id = auth.uid()
  ) or exists (
    select 1 from public.waypoint_guide_members m
    where m.guide_id = p_guide_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.can_edit_place(p_place_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.waypoint_places p
    where p.id = p_place_id and public.can_edit_guide(p.guide_id)
  );
$$;

revoke all on function public.is_guide_owner(uuid)  from public;
revoke all on function public.can_edit_guide(uuid)  from public;
revoke all on function public.can_edit_place(uuid)  from public;
grant execute on function public.is_guide_owner(uuid)  to anon, authenticated;
grant execute on function public.can_edit_guide(uuid)  to anon, authenticated;
grant execute on function public.can_edit_place(uuid)  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.waypoint_guide_members enable row level security;
alter table public.waypoint_follows       enable row level security;
alter table public.waypoint_saves         enable row level security;
alter table public.waypoint_comments      enable row level security;

-- users: handle + display name are public identity (needed for bylines,
-- follow lists, comments, and adding co-authors by handle).
create policy "users: public read" on public.waypoint_users
  for select to anon, authenticated using (true);

-- guides: co-authors can read (and, via places/photos, edit content of) a guide.
-- Only the owner can change guide-level settings (existing "owner all" policy).
create policy "guides: member read" on public.waypoint_guides
  for select to authenticated using (public.can_edit_guide(id));

-- places / photos: owner OR co-author may write; public read stays as-is.
drop policy "places: owner all" on public.waypoint_places;
create policy "places: editors all" on public.waypoint_places
  for all to authenticated
  using (public.can_edit_guide(guide_id))
  with check (public.can_edit_guide(guide_id));

drop policy "photos: owner all" on public.waypoint_photos;
create policy "photos: editors all" on public.waypoint_photos
  for all to authenticated
  using (public.can_edit_place(place_id))
  with check (public.can_edit_place(place_id));

-- members: visible on public guides and to owner/members; owner manages;
-- a member may remove themself.
create policy "members: read" on public.waypoint_guide_members
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or public.can_edit_guide(guide_id)
    or exists (select 1 from public.waypoint_guides g
               where g.id = guide_id and g.is_public)
  );
create policy "members: owner add" on public.waypoint_guide_members
  for insert to authenticated
  with check (public.is_guide_owner(guide_id));
create policy "members: owner or self remove" on public.waypoint_guide_members
  for delete to authenticated
  using (public.is_guide_owner(guide_id) or user_id = (select auth.uid()));

-- follows: public graph; you manage only your own follows
create policy "follows: public read" on public.waypoint_follows
  for select to anon, authenticated using (true);
create policy "follows: follow as self" on public.waypoint_follows
  for insert to authenticated with check (follower_id = (select auth.uid()));
create policy "follows: unfollow as self" on public.waypoint_follows
  for delete to authenticated using (follower_id = (select auth.uid()));

-- saves: private to the saver; only guides they can see
create policy "saves: read own" on public.waypoint_saves
  for select to authenticated using (user_id = (select auth.uid()));
create policy "saves: save visible guide" on public.waypoint_saves
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.waypoint_guides g where g.id = guide_id)
  );
create policy "saves: unsave own" on public.waypoint_saves
  for delete to authenticated using (user_id = (select auth.uid()));

-- comments: readable wherever the guide is readable (guide RLS applies in the
-- subquery); write as yourself; delete your own or any on a guide you own.
create policy "comments: read on visible guide" on public.waypoint_comments
  for select to anon, authenticated
  using (exists (select 1 from public.waypoint_guides g where g.id = guide_id));
create policy "comments: add as self" on public.waypoint_comments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.waypoint_guides g where g.id = guide_id)
  );
create policy "comments: delete own or guide owner" on public.waypoint_comments
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_guide_owner(guide_id));

-- ---------------------------------------------------------------------------
-- Realtime: live place/photo edits and comments. RLS still gates delivery.
-- FULL replica identity so DELETE payloads carry guide_id/place_id.
-- ---------------------------------------------------------------------------

alter table public.waypoint_places   replica identity full;
alter table public.waypoint_photos   replica identity full;
alter table public.waypoint_comments replica identity full;

alter publication supabase_realtime add table
  public.waypoint_places, public.waypoint_photos, public.waypoint_comments;
