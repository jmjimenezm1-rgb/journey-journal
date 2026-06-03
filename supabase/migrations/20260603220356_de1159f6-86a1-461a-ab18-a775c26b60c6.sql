create schema if not exists private;

grant usage on schema private to anon, authenticated, service_role;

create or replace function private.can_view_resource(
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

grant execute on function private.can_view_resource(uuid, public.shareable_resource_type, uuid, uuid, public.content_visibility) to anon, authenticated, service_role;

alter policy "view accessible trips" on public.trips
using (private.can_view_resource(auth.uid(), 'trip', id, user_id, visibility));

alter policy "view accessible cities" on public.cities
using (private.can_view_resource(auth.uid(), 'city', id, user_id, visibility));

alter policy "view accessible photos" on public.photos
using (private.can_view_resource(auth.uid(), 'photo', id, user_id, visibility));

alter policy "view accessible places" on public.places
using (private.can_view_resource(auth.uid(), 'place', id, user_id, visibility));

alter policy "view accessible restaurants" on public.restaurants
using (private.can_view_resource(auth.uid(), 'restaurant', id, user_id, visibility));

alter policy "view accessible hotels" on public.hotels
using (private.can_view_resource(auth.uid(), 'hotel', id, user_id, visibility));

drop function if exists public.can_view_resource(uuid, public.shareable_resource_type, uuid, uuid, public.content_visibility);