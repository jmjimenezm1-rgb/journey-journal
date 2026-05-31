
-- Place categories
DO $$ BEGIN
  CREATE TYPE public.place_category AS ENUM ('monument','museum','viewpoint','park','beach','market','nightlife','shop','experience','other');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  name text NOT NULL,
  category public.place_category NOT NULL DEFAULT 'other',
  description text,
  address text,
  lat numeric, lng numeric,
  rating int CHECK (rating BETWEEN 0 AND 5),
  visited boolean NOT NULL DEFAULT false,
  cover_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  name text NOT NULL,
  cuisine text,
  price_level text,
  address text,
  lat numeric, lng numeric,
  rating int CHECK (rating BETWEEN 0 AND 5),
  notes text,
  visited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hotels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  lat numeric, lng numeric,
  check_in date, check_out date,
  price numeric,
  rating int CHECK (rating BETWEEN 0 AND 5),
  notes text,
  booking_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.places TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hotels TO authenticated;
GRANT ALL ON public.places, public.restaurants, public.hotels TO service_role;

ALTER TABLE public.places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotels ENABLE ROW LEVEL SECURITY;

-- places policies
CREATE POLICY "users select own places" ON public.places FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users insert own places" ON public.places FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own places" ON public.places FOR UPDATE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users delete own places" ON public.places FOR DELETE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

-- restaurants policies
CREATE POLICY "users select own restaurants" ON public.restaurants FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users insert own restaurants" ON public.restaurants FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own restaurants" ON public.restaurants FOR UPDATE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users delete own restaurants" ON public.restaurants FOR DELETE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

-- hotels policies
CREATE POLICY "users select own hotels" ON public.hotels FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users insert own hotels" ON public.hotels FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own hotels" ON public.hotels FOR UPDATE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "users delete own hotels" ON public.hotels FOR DELETE TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(),'admin'));

-- Admin policies for existing tables
CREATE POLICY "admins manage all trips" ON public.trips FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admins manage all cities" ON public.cities FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admins manage all photos" ON public.photos FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE INDEX IF NOT EXISTS idx_places_city ON public.places(city_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON public.restaurants(city_id);
CREATE INDEX IF NOT EXISTS idx_hotels_city ON public.hotels(city_id);
