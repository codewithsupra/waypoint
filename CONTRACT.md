# Waypoint - Contract

Data model and build rules for Waypoint. Read before implementing any feature.

## Data Model

Guides belong to a user, places to a guide, photos to a place.

```
users
    id, handle, display_name

guides
    id, user_id, title, description, cover_photo_url, is_public, slug

places
    id, guide_id, name, address, notes, rating, category, sort_order, location geography(Point, 4326)

photos
    id, place_id, storage_path, caption, sort_order
```

## Rules
- Enable the PostGIS extension before any location work
- 'location' is geography(Point, 4326) - never two number columns
- Add a spatial (GiST) index on places.location
- Row Level Security on every table: a user reads/writes only their own guides; public guides are readable by anyone when is_public is true
- Slugs are unique, URL-safe, generated when a guide is created

## Social tables
```
waypoint_guide_members  guide_id, user_id, role('editor')      -- co-authors; owner stays guides.user_id
waypoint_follows        follower_id, followee_id               -- no self-follow
waypoint_saves          user_id, guide_id
waypoint_comments       id, guide_id, user_id, body (1-2000 chars)
```
- Co-authors may write places and photos; only the owner changes guide settings, publishes, or manages co-authors
- Comments and saves are only allowed on guides the caller can read
- Realtime publication includes places, photos, comments (RLS still applies to delivery)
