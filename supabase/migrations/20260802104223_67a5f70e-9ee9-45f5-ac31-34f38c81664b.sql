ALTER TABLE public.photos
  ADD COLUMN IF NOT EXISTS site_type text,
  ADD COLUMN IF NOT EXISTS site_id uuid,
  ADD COLUMN IF NOT EXISTS site_name text;

ALTER TABLE public.instagram_embeds
  ADD COLUMN IF NOT EXISTS site_type text,
  ADD COLUMN IF NOT EXISTS site_id uuid,
  ADD COLUMN IF NOT EXISTS site_name text;

DO $$ BEGIN
  ALTER TABLE public.photos ADD CONSTRAINT photos_site_type_check CHECK (site_type IS NULL OR site_type IN ('place','restaurant','hotel'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.instagram_embeds ADD CONSTRAINT instagram_embeds_site_type_check CHECK (site_type IS NULL OR site_type IN ('place','restaurant','hotel'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS photos_site_idx ON public.photos (site_type, site_id);
CREATE INDEX IF NOT EXISTS instagram_embeds_site_idx ON public.instagram_embeds (site_type, site_id);