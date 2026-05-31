create type public.app_role as enum ('admin','collaborator','reader');
create type public.trip_status as enum ('planned','ongoing','finished');
create type public.photo_category as enum ('monument','food','nature','museum','beach','experience','other');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  bio text,
  avatar_url text,
  country text,
  social_links jsonb default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "profiles readable by all" on public.profiles for select using (true);
create policy "users update own profile" on public.profiles for update to authenticated using (auth.uid() = id);
create policy "users insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "users read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)), new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'collaborator') on conflict do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  countries text[] not null default '{}',
  start_date date,
  end_date date,
  description text,
  budget numeric,
  tags text[] not null default '{}',
  status trip_status not null default 'planned',
  cover_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.trips to authenticated;
grant all on public.trips to service_role;
alter table public.trips enable row level security;
create policy "users select own trips" on public.trips for select to authenticated using (auth.uid() = user_id);
create policy "users insert own trips" on public.trips for insert to authenticated with check (auth.uid() = user_id);
create policy "users update own trips" on public.trips for update to authenticated using (auth.uid() = user_id);
create policy "users delete own trips" on public.trips for delete to authenticated using (auth.uid() = user_id);

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  country text not null,
  description text,
  best_season text,
  climate text,
  language text,
  currency text,
  cost_level text,
  recommended_days int,
  cover_url text,
  lat numeric,
  lng numeric,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.cities to authenticated;
grant all on public.cities to service_role;
alter table public.cities enable row level security;
create policy "users select own cities" on public.cities for select to authenticated using (auth.uid() = user_id);
create policy "users insert own cities" on public.cities for insert to authenticated with check (auth.uid() = user_id);
create policy "users update own cities" on public.cities for update to authenticated using (auth.uid() = user_id);
create policy "users delete own cities" on public.cities for delete to authenticated using (auth.uid() = user_id);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete set null,
  city_id uuid references public.cities(id) on delete set null,
  storage_path text not null,
  url text not null,
  caption text,
  category photo_category default 'other',
  taken_at timestamptz,
  lat numeric,
  lng numeric,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.photos to authenticated;
grant all on public.photos to service_role;
alter table public.photos enable row level security;
create policy "users select own photos" on public.photos for select to authenticated using (auth.uid() = user_id);
create policy "users insert own photos" on public.photos for insert to authenticated with check (auth.uid() = user_id);
create policy "users update own photos" on public.photos for update to authenticated using (auth.uid() = user_id);
create policy "users delete own photos" on public.photos for delete to authenticated using (auth.uid() = user_id);

create index on public.trips (user_id, created_at desc);
create index on public.cities (user_id, name);
create index on public.photos (user_id, created_at desc);
create index on public.photos (trip_id);
create index on public.photos (city_id);

insert into storage.buckets (id, name, public) values ('travel-photos','travel-photos', true) on conflict do nothing;
create policy "photos public read" on storage.objects for select using (bucket_id = 'travel-photos');
create policy "users upload own photos" on storage.objects for insert to authenticated with check (bucket_id = 'travel-photos' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "users update own photos st" on storage.objects for update to authenticated using (bucket_id = 'travel-photos' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "users delete own photos st" on storage.objects for delete to authenticated using (bucket_id = 'travel-photos' and auth.uid()::text = (storage.foldername(name))[1]);