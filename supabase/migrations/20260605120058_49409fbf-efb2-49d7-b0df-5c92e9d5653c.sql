ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS photos_trip_favorite_idx ON public.photos(trip_id) WHERE is_favorite;