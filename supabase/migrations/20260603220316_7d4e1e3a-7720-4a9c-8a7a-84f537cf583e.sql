create type public.content_visibility as enum ('private', 'public');
create type public.shareable_resource_type as enum ('trip', 'city', 'photo', 'place', 'restaurant', 'hotel');

alter table public.trips add column if not exists visibility public.content_visibility not null default 'private';
alter table public.cities add column if not exists visibility public.content_visibility not null default 'private';
alter table public.photos add column if not exists visibility public.content_visibility not null default 'private';
alter table public.places add column if not exists visibility public.content_visibility not null default 'private';
alter table public.restaurants add column if not exists visibility public.content_visibility not null default 'private';
alter table public.hotels add column if not exists visibility public.content_visibility not null default 'private';

create table public.resource_access (
  id uuid primary key default gen_random_uuid(),
  resource_type public.shareable_resource_type not null,
  resource_id uuid not null,
  owner_user_id uuid not null,
  grantee_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (resource_type, resource_id, grantee_user_id),
  check (owner_user_id <> grantee_user_id)
);

grant select, insert, update, delete on public.resource_access to authenticated;
grant all on public.resource_access to service_role;

grant select on public.trips to anon;
grant select on public.cities to anon;
grant select on public.photos to anon;
grant select on public.places to anon;
grant select on public.restaurants to anon;
grant select on public.hotels to anon;

alter table public.resource_access enable row level security;

create or replace function public.can_view_resource(
  _viewer_id uuid,
  _resource_type public.shareable_resource_type,
  _resource_id uuid,
  _owner_user_id uuid,
  _visibility public.content_visibility
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    _visibility = 'public'
    or (_viewer_id is not null and _viewer_id = _owner_user_id)
    or (_viewer_id is not null and public.has_role(_viewer_id, 'admin'))
    or (
      _viewer_id is not null
      and exists (
        select 1
        from public.resource_access ra
        where ra.resource_type = _resource_type
          and ra.resource_id = _resource_id
          and ra.grantee_user_id = _viewer_id
      )
    )
$$;

create policy "owners manage resource access" on public.resource_access
for all to authenticated
using (auth.uid() = owner_user_id or public.has_role(auth.uid(), 'admin'))
with check (auth.uid() = owner_user_id or public.has_role(auth.uid(), 'admin'));

create policy "grantees can read resource access" on public.resource_access
for select to authenticated
using (auth.uid() = grantee_user_id);

drop policy if exists "users select own trips" on public.trips;
drop policy if exists "users select own cities" on public.cities;
drop policy if exists "users select own photos" on public.photos;
drop policy if exists "users select own places" on public.places;
drop policy if exists "users select own restaurants" on public.restaurants;
drop policy if exists "users select own hotels" on public.hotels;

create policy "view accessible trips" on public.trips
for select to public
using (public.can_view_resource(auth.uid(), 'trip', id, user_id, visibility));

create policy "view accessible cities" on public.cities
for select to public
using (public.can_view_resource(auth.uid(), 'city', id, user_id, visibility));

create policy "view accessible photos" on public.photos
for select to public
using (public.can_view_resource(auth.uid(), 'photo', id, user_id, visibility));

create policy "view accessible places" on public.places
for select to public
using (public.can_view_resource(auth.uid(), 'place', id, user_id, visibility));

create policy "view accessible restaurants" on public.restaurants
for select to public
using (public.can_view_resource(auth.uid(), 'restaurant', id, user_id, visibility));

create policy "view accessible hotels" on public.hotels
for select to public
using (public.can_view_resource(auth.uid(), 'hotel', id, user_id, visibility));

create index if not exists idx_resource_access_lookup on public.resource_access(resource_type, resource_id, grantee_user_id);
create index if not exists idx_trips_visibility on public.trips(visibility);
create index if not exists idx_cities_visibility on public.cities(visibility);
create index if not exists idx_photos_visibility on public.photos(visibility);
create index if not exists idx_places_visibility on public.places(visibility);
create index if not exists idx_restaurants_visibility on public.restaurants(visibility);
create index if not exists idx_hotels_visibility on public.hotels(visibility);