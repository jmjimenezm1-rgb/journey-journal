
-- Enums
DO $$ BEGIN
  CREATE TYPE public.accommodation_type AS ENUM ('hotel','apartment','own','friends_family','undefined');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.transport_type AS ENUM ('own_car','rental_car','train','bus','flight','ferry','metro','taxi','shared','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.reservation_status AS ENUM ('pending','not_required','searched','preselected','booked','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.main_transport AS ENUM ('public','own');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extend trips
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS zona_geografica text,
  ADD COLUMN IF NOT EXISTS numero_dias integer,
  ADD COLUMN IF NOT EXISTS numero_viajeros integer,
  ADD COLUMN IF NOT EXISTS presupuesto_usuario numeric,
  ADD COLUMN IF NOT EXISTS presupuesto_estimado numeric,
  ADD COLUMN IF NOT EXISTS diferencia_presupuesto numeric,
  ADD COLUMN IF NOT EXISTS moneda text,
  ADD COLUMN IF NOT EXISTS medio_transporte_principal public.main_transport,
  ADD COLUMN IF NOT EXISTS estado text DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS propuesta_ia_texto text,
  ADD COLUMN IF NOT EXISTS propuesta_ia_json jsonb,
  ADD COLUMN IF NOT EXISTS fecha_generacion timestamptz,
  ADD COLUMN IF NOT EXISTS observaciones text;

-- Extend trip_cities
ALTER TABLE public.trip_cities
  ADD COLUMN IF NOT EXISTS dias_estancia integer,
  ADD COLUMN IF NOT EXISTS fecha_llegada date,
  ADD COLUMN IF NOT EXISTS fecha_salida date,
  ADD COLUMN IF NOT EXISTS es_solicitada_usuario boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS es_sugerida_ia boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS es_pivote boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS tipo_alojamiento public.accommodation_type DEFAULT 'undefined',
  ADD COLUMN IF NOT EXISTS tiene_alojamiento_propio boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS coste_estimado numeric,
  ADD COLUMN IF NOT EXISTS clima_esperado text,
  ADD COLUMN IF NOT EXISTS moneda text,
  ADD COLUMN IF NOT EXISTS observaciones text;

-- Extend places
ALTER TABLE public.places
  ADD COLUMN IF NOT EXISTS prioridad integer,
  ADD COLUMN IF NOT EXISTS dia_recomendado integer,
  ADD COLUMN IF NOT EXISTS duracion_estimada_min integer,
  ADD COLUMN IF NOT EXISTS coste_estimado numeric,
  ADD COLUMN IF NOT EXISTS requiere_reserva boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL;

-- Extend hotels
ALTER TABLE public.hotels
  ADD COLUMN IF NOT EXISTS zona_recomendada text,
  ADD COLUMN IF NOT EXISTS numero_noches integer,
  ADD COLUMN IF NOT EXISTS enlace_busqueda_booking text,
  ADD COLUMN IF NOT EXISTS localizador_reserva text,
  ADD COLUMN IF NOT EXISTS estado_reserva public.reservation_status DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL;

-- Transports table
CREATE TABLE IF NOT EXISTS public.transports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  city_origen_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  city_destino_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  nombre_ciudad_origen text,
  nombre_ciudad_destino text,
  fecha_transporte date,
  tipo_transporte public.transport_type NOT NULL DEFAULT 'other',
  compania_operadora text,
  identificador text,
  horario_salida text,
  lugar_salida text,
  horario_llegada text,
  lugar_llegada text,
  duracion_estimada_min integer,
  coste_estimado numeric,
  moneda text,
  localizador_reserva text,
  enlace_reserva text,
  estado_reserva public.reservation_status NOT NULL DEFAULT 'pending',
  observaciones text,
  orden integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transports TO authenticated;
GRANT SELECT ON public.transports TO anon;
GRANT ALL ON public.transports TO service_role;

ALTER TABLE public.transports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "transports owner all" ON public.transports FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "transports public read" ON public.transports FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.visibility = 'public'));

CREATE TRIGGER transports_set_updated_at BEFORE UPDATE ON public.transports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed 'viajes' prompt
INSERT INTO public.ai_prompts (title, module, body)
VALUES (
  'Generador de viajes',
  'viajes',
  'Eres un experto planificador de viajes. Recibirás filtros del usuario. Devuelve EXACTAMENTE dos bloques separados por marcadores:

===NARRATIVA===
<propuesta detallada del viaje en markdown: resumen ejecutivo, ciudades, orden y justificación, duración, distribución por días, lugares de interés, hoteles/zonas, transportes entre ciudades, costes, presupuesto total, clima, moneda, consejos>

===JSON===
{
  "viaje": {"nombre":"","descripcion":"","zona_geografica":"","numero_dias":0,"numero_viajeros":0,"presupuesto_estimado":0,"moneda":"EUR","medio_transporte_principal":"public"},
  "ciudades": [{"nombre":"","pais":"","orden":1,"dias":0,"fecha_llegada":null,"fecha_salida":null,"es_pivote":false,"tipo_alojamiento":"hotel","tiene_alojamiento_propio":false,"coste_estimado":0,"clima":"","lat":0,"lng":0}],
  "lugares_interes": [{"ciudad":"","nombre":"","tipo":"","descripcion":"","prioridad":1,"dia":1,"duracion_min":60,"coste":0,"lat":0,"lng":0}],
  "hoteles": [{"ciudad":"","nombre":"","zona":"","checkin":null,"checkout":null,"noches":0,"coste":0,"web":""}],
  "transportes": [{"origen":"","destino":"","fecha":null,"tipo":"train","compania":"","salida":"","llegada":"","duracion_min":0,"coste":0}],
  "presupuesto": {"total_estimado":0, "por_bloque":{"alojamiento":0,"transporte":0,"comida":0,"actividades":0,"otros":0}}
}

Los filtros del usuario son:
{{input}}

Si falta duración, propón la óptima. Si falta presupuesto, estíma uno. Si el presupuesto del usuario es menor que el estimado, incluye recomendaciones en la narrativa. Para ciudades con alojamiento propio marcadas como pivote, NO incluyas hoteles. Genera transportes entre cada par de ciudades consecutivas.'
)
ON CONFLICT DO NOTHING;
