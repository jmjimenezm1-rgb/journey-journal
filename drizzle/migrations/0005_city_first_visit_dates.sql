create or replace function public.city_first_visits(_city_ids uuid[])
returns table(city_id uuid, start_date date, pos integer)
language sql stable security definer set search_path = public as $$
  select distinct on (tc.city_id) tc.city_id, t.start_date, tc.position
  from trip_cities tc
  join trips t on t.id = tc.trip_id
  join cities c on c.id = tc.city_id
  where tc.city_id = any(_city_ids)
    and t.user_id = c.user_id
    and (c.visibility = 'public' or c.user_id = auth.uid() or has_role(auth.uid(),'admin'))
  order by tc.city_id, t.start_date asc nulls last, tc.position
$$;
grant execute on function public.city_first_visits(uuid[]) to anon, authenticated, service_role;