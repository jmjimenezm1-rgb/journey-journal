-- Los perfiles no tienen visibilidad privada: la privacidad se aplica a
-- viajes, ciudades, lugares y medios, no al registro del perfil.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.profiles TO anon, authenticated;

DROP POLICY IF EXISTS "profiles readable by all" ON public.profiles;

CREATE POLICY "profiles readable by all"
  ON public.profiles
  FOR SELECT
  USING (true);
