CREATE INDEX IF NOT EXISTS photos_storage_path_idx ON public.photos (storage_path);
CREATE INDEX IF NOT EXISTS home_media_storage_path_idx ON public.home_media (storage_path);