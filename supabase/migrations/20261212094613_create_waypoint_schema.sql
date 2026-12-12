-- Waypoint schema, per CONTRACT.md

-- 1. PostGIS first, before any location work
create extension if not exists postgis with schema extensions;

-- 2. Tables ---------------------------------------------------------------

create table public.users (
  id           uuid primary key references auth.users (id) on delete cascade,
  handle       text not null unique,
  display_name text not null,
  created_at   timestamptz not null default now()
);

create table public.guides (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users (id) on delete cascade,
  title           text not null,
  description     text,
  cover_photo_url text,
  is_public       boolean not null default false,
  slug            text not null unique,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.places (
  id         uuid primary key default gen_random_uuid(),
  guide_id   uuid not null references public.guides (id) on delete cascade,
  name       text not null,
  address    text,
  notes      text,
  rating     smallint check (rating between 1 and 5),
  category   text,
  sort_order integer not null default 0,
  location   extensions.geography(Point, 4326) not null,
  created_at timestamptz not null default now()
);

create table public.photos (
  id           uuid primary key default gen_random_uuid(),
  place_id     uuid not null references public.places (id) on delete cascade,
  storage_path text not null,
  caption      text,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- 3. Indexes --------------------------------------------------------------

-- Spatial (GiST) index on places.location
create index places_location_gist_idx on public.places using gist (location);

-- Foreign-key lookups (RLS policies and list views hit these)
create index guides_user_id_idx on public.guides (user_id);
create index places_guide_id_idx on public.places (guide_id);
create index photos_place_id_idx on public.photos (place_id);

-- 4. Slug generation: unique, URL-safe, set when a guide is created -------

create or replace function public.generate_guide_slug()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  base      text;
  candidate text;
begin
  -- Respect an explicit slug only if it is already URL-safe
  if new.slug is not null and new.slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    return new;
  end if;

  base := trim(both '-' from regexp_replace(lower(coalesce(new.title, '')), '[^a-z0-9]+', '-', 'g'));
  if base = '' then
    base := 'guide';
  end if;

  loop
    candidate := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    exit when not exists (select 1 from public.guides where slug = candidate);
  end loop;

  new.slug := candidate;
  return new;
end;
$$;

-- slug is NOT NULL, so give inserts a placeholder the trigger replaces
alter table public.guides alter column slug set default '';

create trigger guides_generate_slug
  before insert on public.guides
  for each row execute function public.generate_guide_slug();

-- Keep updated_at fresh
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger guides_touch_updated_at
  before update on public.guides
  for each row execute function public.touch_updated_at();

-- 5. Row Level Security on every table ------------------------------------

alter table public.users  enable row level security;
alter table public.guides enable row level security;
alter table public.places enable row level security;
alter table public.photos enable row level security;

-- users: a user reads and writes only their own row
create policy "users: select own" on public.users
  for select to authenticated using (id = (select auth.uid()));
create policy "users: insert own" on public.users
  for insert to authenticated with check (id = (select auth.uid()));
create policy "users: update own" on public.users
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- guides: owner has full access; anyone can read a public guide
create policy "guides: owner all" on public.guides
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "guides: public read" on public.guides
  for select to anon, authenticated using (is_public);

-- places: owner of the parent guide has full access; public if guide is public
create policy "places: owner all" on public.places
  for all to authenticated
  using (exists (select 1 from public.guides g
                 where g.id = places.guide_id and g.user_id = (select auth.uid())))
  with check (exists (select 1 from public.guides g
                      where g.id = places.guide_id and g.user_id = (select auth.uid())));
create policy "places: public read" on public.places
  for select to anon, authenticated
  using (exists (select 1 from public.guides g
                 where g.id = places.guide_id and g.is_public));

-- photos: same chain, via place -> guide
create policy "photos: owner all" on public.photos
  for all to authenticated
  using (exists (select 1 from public.places p join public.guides g on g.id = p.guide_id
                 where p.id = photos.place_id and g.user_id = (select auth.uid())))
  with check (exists (select 1 from public.places p join public.guides g on g.id = p.guide_id
                      where p.id = photos.place_id and g.user_id = (select auth.uid())));
create policy "photos: public read" on public.photos
  for select to anon, authenticated
  using (exists (select 1 from public.places p join public.guides g on g.id = p.guide_id
                 where p.id = photos.place_id and g.is_public));
