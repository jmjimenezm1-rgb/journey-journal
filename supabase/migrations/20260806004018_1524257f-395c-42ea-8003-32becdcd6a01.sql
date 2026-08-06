ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS birth_city text,
  ADD COLUMN IF NOT EXISTS residence_city text,
  ADD COLUMN IF NOT EXISTS residence_country text,
  ADD COLUMN IF NOT EXISTS km_tren numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_autobus numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_coche numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_metro numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_barco numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_andando numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS km_bicicleta numeric NOT NULL DEFAULT 0;

ALTER TABLE public.cities
  ADD COLUMN IF NOT EXISTS dias integer;