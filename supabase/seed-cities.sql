-- Seeds two public guides (Amsterdam, Kolkata) for an existing account.
-- Usage: replace __OWNER_EMAIL__ with the account's email, then run against the DB.
-- Idempotent: fixed IDs + ON CONFLICT DO NOTHING. No photos are seeded.

do $seed$
declare
  v_owner uuid;
  v_name  text;
  v_amsterdam uuid := 'a1000000-0000-4000-8000-000000000001';
  v_kolkata   uuid := 'a1000000-0000-4000-8000-000000000002';
begin
  select id, coalesce(raw_user_meta_data ->> 'display_name', split_part(email, '@', 1))
    into v_owner, v_name
  from auth.users where email = '__OWNER_EMAIL__';

  if v_owner is null then
    raise exception 'No account found for the given email';
  end if;

  insert into public.waypoint_users (id, handle, display_name)
  values (v_owner,
          regexp_replace(lower(split_part('__OWNER_EMAIL__', '@', 1)), '[^a-z0-9_]+', '_', 'g'),
          v_name)
  on conflict (id) do nothing;

  insert into public.waypoint_guides (id, user_id, title, description, is_public, slug)
  values
    (v_amsterdam, v_owner, 'Amsterdam',
     'Canals, world-class museums and brown cafés: a first-visit loop through the city''s calmest and most beautiful corners.',
     true, 'pending'),
    (v_kolkata, v_owner, 'Kolkata',
     'The City of Joy: colonial landmarks, riverside ghats, College Street''s book stalls and the best of Bengali food.',
     true, 'pending')
  on conflict (id) do nothing;

  insert into public.waypoint_places (id, guide_id, name, address, notes, rating, category, sort_order, location)
  select p.id, p.guide_id, p.name, p.address, p.notes, p.rating, p.category, p.sort_order,
         st_setsrid(st_makepoint(p.lng, p.lat), 4326)::extensions.geography
  from (values
    ('a2000000-0000-4000-8000-000000000101'::uuid, v_amsterdam, 'Rijksmuseum', 'Museumstraat 1, 1071 XX Amsterdam',
     'The national museum: Rembrandt''s Night Watch, Vermeer''s Milkmaid and a superb Dutch Golden Age collection. Book a timed ticket.', 5, 'museum', 0, 52.3600, 4.8852),
    ('a2000000-0000-4000-8000-000000000102', v_amsterdam, 'Van Gogh Museum', 'Museumplein 6, 1071 DJ Amsterdam',
     'The largest Van Gogh collection anywhere, laid out chronologically. Go early; it sells out.', 5, 'museum', 1, 52.3584, 4.8811),
    ('a2000000-0000-4000-8000-000000000103', v_amsterdam, 'Anne Frank House', 'Prinsengracht 263-267, 1016 GV Amsterdam',
     'The Secret Annex where Anne Frank hid. Sobering and essential; tickets are released online weeks ahead.', 5, 'museum', 2, 52.3752, 4.8840),
    ('a2000000-0000-4000-8000-000000000104', v_amsterdam, 'Vondelpark', 'Vondelpark, 1071 AA Amsterdam',
     'The city''s living room: ponds, picnics, open-air theatre in summer. Best on a bike.', 4, 'park', 3, 52.3579, 4.8686),
    ('a2000000-0000-4000-8000-000000000105', v_amsterdam, 'Begijnhof', 'Begijnhof 30, 1012 TA Amsterdam',
     'A hidden 14th-century courtyard of almshouses just off the busy Spui. Quiet, so keep it quiet.', 4, 'landmark', 4, 52.3695, 4.8896),
    ('a2000000-0000-4000-8000-000000000106', v_amsterdam, 'Noordermarkt', 'Noordermarkt, 1015 NA Amsterdam',
     'Saturday organic farmers'' market and Monday morning flea market in the Jordaan. Coffee at Winkel 43 nearby.', 4, 'market', 5, 52.3794, 4.8896),
    ('a2000000-0000-4000-8000-000000000107', v_amsterdam, 'Albert Cuyp Market', 'Albert Cuypstraat, 1073 BD Amsterdam',
     'Amsterdam''s biggest street market: stroopwafels, herring, cheese and everything else. Open Monday to Saturday.', 4, 'market', 6, 52.3556, 4.8944),
    ('a2000000-0000-4000-8000-000000000108', v_amsterdam, 'NEMO Science Museum Rooftop', 'Oosterdok 2, 1011 VX Amsterdam',
     'A free public rooftop terrace with a wide view over the harbour and old centre.', 3, 'attraction', 7, 52.3739, 4.9123),

    ('a2000000-0000-4000-8000-000000000201', v_kolkata, 'Victoria Memorial', 'Queen''s Way, Maidan, Kolkata 700071',
     'White-marble colonial monument and museum set in manicured gardens. Beautiful at golden hour.', 5, 'landmark', 0, 22.5448, 88.3426),
    ('a2000000-0000-4000-8000-000000000202', v_kolkata, 'Howrah Bridge', 'Howrah Bridge, Kolkata 700001',
     'The great cantilever bridge over the Hooghly, carrying a constant river of people and taxis. Walk it at dusk.', 5, 'landmark', 1, 22.5851, 88.3468),
    ('a2000000-0000-4000-8000-000000000203', v_kolkata, 'Prinsep Ghat', 'Strand Road, Kolkata 700001',
     'Riverside promenade by the Vidyasagar Setu: chai, boat rides and evening breezes.', 4, 'landmark', 2, 22.5604, 88.3341),
    ('a2000000-0000-4000-8000-000000000204', v_kolkata, 'College Street Boi Para', 'College Street, Kolkata 700073',
     'A mile of second-hand bookstalls and the legendary Indian Coffee House upstairs.', 5, 'attraction', 3, 22.5742, 88.3639),
    ('a2000000-0000-4000-8000-000000000205', v_kolkata, 'Kumartuli', 'Kumartuli, Kolkata 700005',
     'The potters'' quarter where Durga idols are sculpted. Visit before Durga Puja to see them half-finished.', 4, 'attraction', 4, 22.5983, 88.3637),
    ('a2000000-0000-4000-8000-000000000206', v_kolkata, 'Indian Museum', '27 Jawaharlal Nehru Road, Kolkata 700016',
     'India''s oldest and largest museum, founded in 1814, with an Egyptian mummy and Mauryan art.', 4, 'museum', 5, 22.5581, 88.3511),
    ('a2000000-0000-4000-8000-000000000207', v_kolkata, 'Dakshineswar Kali Temple', 'Dakshineswar, Kolkata 700076',
     'Riverside temple of Ramakrishna, a short ride north. Go on a weekday morning.', 4, 'landmark', 6, 22.6554, 88.3578),
    ('a2000000-0000-4000-8000-000000000208', v_kolkata, 'Park Street', 'Park Street, Kolkata 700016',
     'The classic food street: kathi rolls, Flurys breakfast, and the Christmas lights in December.', 4, 'attraction', 7, 22.5535, 88.3517)
  ) as p(id, guide_id, name, address, notes, rating, category, sort_order, lat, lng)
  on conflict (id) do nothing;
end
$seed$;
