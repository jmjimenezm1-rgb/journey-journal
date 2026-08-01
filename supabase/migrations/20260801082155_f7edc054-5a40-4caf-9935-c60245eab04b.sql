
CREATE TABLE public.city_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  city_id uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
  trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL,
  title text NOT NULL,
  num_days integer NOT NULL DEFAULT 1,
  notes text,
  generated_by_ai boolean NOT NULL DEFAULT false,
  visibility content_visibility NOT NULL DEFAULT 'private',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.city_route_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.city_routes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  day_number integer NOT NULL,
  title text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (route_id, day_number)
);

CREATE TABLE public.city_route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_id uuid NOT NULL REFERENCES public.city_route_days(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  place_id uuid REFERENCES public.places(id) ON DELETE CASCADE,
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE CASCADE,
  hotel_id uuid REFERENCES public.hotels(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  duracion_min integer,
  coste_estimado numeric,
  hora_prevista text,
  comentario text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_city_routes_city ON public.city_routes(city_id);
CREATE INDEX idx_city_route_days_route ON public.city_route_days(route_id);
CREATE INDEX idx_city_route_stops_day ON public.city_route_stops(day_id);

GRANT SELECT ON public.city_routes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.city_routes TO authenticated;
GRANT ALL ON public.city_routes TO service_role;

GRANT SELECT ON public.city_route_days TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.city_route_days TO authenticated;
GRANT ALL ON public.city_route_days TO service_role;

GRANT SELECT ON public.city_route_stops TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.city_route_stops TO authenticated;
GRANT ALL ON public.city_route_stops TO service_role;

ALTER TABLE public.city_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.city_route_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.city_route_stops ENABLE ROW LEVEL SECURITY;

CREATE POLICY "view accessible city_routes" ON public.city_routes FOR SELECT
USING (
  visibility = 'public'
  OR EXISTS (SELECT 1 FROM public.cities c WHERE c.id = city_routes.city_id AND c.visibility = 'public')
  OR (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  OR (auth.uid() IS NOT NULL AND has_role(auth.uid(), 'admin'))
);
CREATE POLICY "users insert own city_routes" ON public.city_routes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own city_routes" ON public.city_routes FOR UPDATE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));
CREATE POLICY "users delete own city_routes" ON public.city_routes FOR DELETE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));

CREATE POLICY "view accessible city_route_days" ON public.city_route_days FOR SELECT
USING (EXISTS (SELECT 1 FROM public.city_routes r WHERE r.id = city_route_days.route_id));
CREATE POLICY "users insert own city_route_days" ON public.city_route_days FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own city_route_days" ON public.city_route_days FOR UPDATE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));
CREATE POLICY "users delete own city_route_days" ON public.city_route_days FOR DELETE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));

CREATE POLICY "view accessible city_route_stops" ON public.city_route_stops FOR SELECT
USING (EXISTS (SELECT 1 FROM public.city_route_days d WHERE d.id = city_route_stops.day_id));
CREATE POLICY "users insert own city_route_stops" ON public.city_route_stops FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "users update own city_route_stops" ON public.city_route_stops FOR UPDATE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));
CREATE POLICY "users delete own city_route_stops" ON public.city_route_stops FOR DELETE TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_city_routes_updated BEFORE UPDATE ON public.city_routes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_city_route_days_updated BEFORE UPDATE ON public.city_route_days FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_city_route_stops_updated BEFORE UPDATE ON public.city_route_stops FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
