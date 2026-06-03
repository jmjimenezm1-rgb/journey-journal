drop policy if exists "view accessible trips" on public.trips;
drop policy if exists "view accessible cities" on public.cities;
drop policy if exists "view accessible photos" on public.photos;
drop policy if exists "view accessible places" on public.places;
drop policy if exists "view accessible restaurants" on public.restaurants;
drop policy if exists "view accessible hotels" on public.hotels;

create policy "view accessible trips" on public.trips
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'trip'
      and ra.resource_id = trips.id
      and ra.grantee_user_id = auth.uid()
  )
);

create policy "view accessible cities" on public.cities
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'city'
      and ra.resource_id = cities.id
      and ra.grantee_user_id = auth.uid()
  )
);

create policy "view accessible photos" on public.photos
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'photo'
      and ra.resource_id = photos.id
      and ra.grantee_user_id = auth.uid()
  )
);

create policy "view accessible places" on public.places
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'place'
      and ra.resource_id = places.id
      and ra.grantee_user_id = auth.uid()
  )
);

create policy "view accessible restaurants" on public.restaurants
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'restaurant'
      and ra.resource_id = restaurants.id
      and ra.grantee_user_id = auth.uid()
  )
);

create policy "view accessible hotels" on public.hotels
for select to public
using (
  visibility = 'public'
  or (auth.uid() is not null and auth.uid() = user_id)
  or (auth.uid() is not null and public.has_role(auth.uid(), 'admin'))
  or exists (
    select 1 from public.resource_access ra
    where ra.resource_type = 'hotel'
      and ra.resource_id = hotels.id
      and ra.grantee_user_id = auth.uid()
  )
);

revoke all on function private.can_view_resource(uuid, public.shareable_resource_type, uuid, uuid, public.content_visibility) from public, anon, authenticated;
drop function if exists private.can_view_resource(uuid, public.shareable_resource_type, uuid, uuid, public.content_visibility);