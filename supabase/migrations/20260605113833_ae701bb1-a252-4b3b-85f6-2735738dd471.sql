
CREATE TABLE public.trip_cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  city_id uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, city_id)
);

CREATE INDEX idx_trip_cities_trip ON public.trip_cities(trip_id, position);
CREATE INDEX idx_trip_cities_city ON public.trip_cities(city_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trip_cities TO authenticated;
GRANT ALL ON public.trip_cities TO service_role;

ALTER TABLE public.trip_cities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "view trip_cities if trip accessible"
ON public.trip_cities FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = trip_cities.trip_id
      AND (
        t.visibility = 'public'
        OR (auth.uid() IS NOT NULL AND auth.uid() = t.user_id)
        OR (auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'))
        OR EXISTS (
          SELECT 1 FROM public.resource_access ra
          WHERE ra.resource_type = 'trip'
            AND ra.resource_id = t.id
            AND ra.grantee_user_id = auth.uid()
        )
      )
  )
);

CREATE POLICY "trip owner manages trip_cities"
ON public.trip_cities FOR ALL
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_cities.trip_id AND t.user_id = auth.uid())
  OR public.has_role(auth.uid(), 'admin')
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_cities.trip_id AND t.user_id = auth.uid())
  OR public.has_role(auth.uid(), 'admin')
);
