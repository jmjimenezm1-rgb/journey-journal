ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS veces_visitado integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS km_avion numeric NOT NULL DEFAULT 0;

UPDATE public.trips SET veces_visitado = 0 WHERE status = 'planned';