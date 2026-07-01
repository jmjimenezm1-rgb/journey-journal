
ALTER TABLE public.cities
  ADD COLUMN IF NOT EXISTS google_place_id text,
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS google_rating numeric,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS website text;

ALTER TABLE public.places
  ADD COLUMN IF NOT EXISTS google_place_id text,
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS google_rating numeric,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS website text;

ALTER TABLE public.hotels
  ADD COLUMN IF NOT EXISTS google_place_id text,
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS google_rating numeric,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS website text;

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS google_place_id text,
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS google_rating numeric,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS website text;

ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS is_cover boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS photos_one_cover_per_trip
  ON public.photos(trip_id) WHERE is_cover AND trip_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS photos_one_cover_per_city
  ON public.photos(city_id) WHERE is_cover AND city_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.instagram_embeds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url text NOT NULL,
  caption text,
  trip_id uuid REFERENCES public.trips(id) ON DELETE CASCADE,
  city_id uuid REFERENCES public.cities(id) ON DELETE CASCADE,
  visibility public.content_visibility NOT NULL DEFAULT 'private',
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.instagram_embeds TO authenticated;
GRANT SELECT ON public.instagram_embeds TO anon;
GRANT ALL ON public.instagram_embeds TO service_role;

ALTER TABLE public.instagram_embeds ENABLE ROW LEVEL SECURITY;

CREATE POLICY "instagram own" ON public.instagram_embeds
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "instagram public read" ON public.instagram_embeds
  FOR SELECT TO anon, authenticated
  USING (visibility = 'public');
