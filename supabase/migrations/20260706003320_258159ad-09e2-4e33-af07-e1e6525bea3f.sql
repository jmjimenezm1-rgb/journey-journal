
-- 1) Pernocta (noches) in trip_cities
ALTER TABLE public.trip_cities ADD COLUMN IF NOT EXISTS noches_pernocta integer;

-- 2) Trip budget items (detailed per concept + city)
CREATE TABLE IF NOT EXISTS public.trip_budget_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null,
  city_id uuid references public.cities(id) on delete set null,
  nombre_ciudad text,
  concepto text not null,
  categoria text,
  amount_min numeric,
  amount_max numeric,
  moneda text,
  notas text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trip_budget_items TO authenticated;
GRANT ALL ON public.trip_budget_items TO service_role;
ALTER TABLE public.trip_budget_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "budget items owner manage" ON public.trip_budget_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (user_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "budget items public via trip" ON public.trip_budget_items
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.visibility = 'public'));
CREATE TRIGGER trg_budget_items_updated BEFORE UPDATE ON public.trip_budget_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX IF NOT EXISTS idx_trip_budget_items_trip ON public.trip_budget_items(trip_id, position);

-- 3) User favorites (polymorphic: photo | instagram)
CREATE TABLE IF NOT EXISTS public.user_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  target_type text not null check (target_type in ('photo','instagram')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);
GRANT SELECT, INSERT, DELETE ON public.user_favorites TO authenticated;
GRANT ALL ON public.user_favorites TO service_role;
ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user favorites self" ON public.user_favorites
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 4) Gallery metadata on instagram_embeds and photos
ALTER TABLE public.instagram_embeds ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.instagram_embeds ADD COLUMN IF NOT EXISTS city_name text;
ALTER TABLE public.instagram_embeds ADD COLUMN IF NOT EXISTS taken_at timestamptz;
ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.photos ADD COLUMN IF NOT EXISTS city_name text;

-- 5) Storage columns for exported trip docs
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS pdf_storage_path text;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS word_storage_path text;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS docs_generated_at timestamptz;

-- 6) Update the "viajes" prompt to require structured budget items & pernocta
UPDATE public.ai_prompts SET body = $prompt$
Eres un planificador de viajes experto. A partir de los datos del usuario, propón una ruta óptima ordenando las ciudades por proximidad geográfica y devolviendo:

- OBLIGATORIO por cada ciudad: al menos 10 lugares de interés reales con nombre, categoría, motivo de visita, horario recomendado y google_maps_url.
- OBLIGATORIO por cada ciudad: al menos 3 restaurantes reales con cocina, horario, motivo de visita y google_maps_url.
- OBLIGATORIO por cada ciudad: al menos 3 hoteles reales con zona, precio orientativo y google_maps_url.
- Para cada ciudad: campo "noches_pernocta" (entero) con las noches recomendadas para pernoctar.
- Transportes reales entre cada par consecutivo de ciudades (tipo, compañía, horario, coste orientativo).

RESPONDE OBLIGATORIAMENTE en dos bloques exactos:

===NARRATIVA===
(Texto en Markdown con el itinerario día a día, descripciones y consejos)

===JSON===
{
  "viaje": {"nombre":"","descripcion":"","zona_geografica":"","ciudad_origen":"","ciudad_destino":"","origen_igual_destino":false,"numero_dias":0,"numero_viajeros":0,"moneda":"EUR"},
  "ciudades": [{"orden":1,"nombre":"","pais":"","dias":0,"noches_pernocta":0,"lat":0,"lng":0,"es_pivote":false,"tipo_alojamiento":"hotel","coste_estimado":0,"clima":"","moneda":""}],
  "lugares_interes": [{"ciudad":"","nombre":"","categoria":"","motivo_visita":"","horario_visita":"","descripcion":"","dia":1,"duracion_min":60,"coste":0,"lat":0,"lng":0,"google_maps_url":""}],
  "restaurantes": [{"ciudad":"","nombre":"","cocina":"","motivo_visita":"","horario":"","descripcion":"","direccion":"","precio":"€€","coste_estimado":0,"lat":0,"lng":0,"google_maps_url":"","web":""}],
  "hoteles": [{"ciudad":"","nombre":"","zona":"","checkin":"","checkout":"","noches":0,"coste":0,"direccion":"","lat":0,"lng":0,"google_maps_url":"","web":""}],
  "transportes": [{"origen":"","destino":"","fecha":"","tipo":"train","compania":"","salida":"","llegada":"","duracion_min":0,"coste":0}],
  "presupuesto": {
    "moneda":"EUR",
    "total_estimado":0,
    "items":[
      {"concepto":"Hotel","ciudad":"","categoria":"hotel","min":0,"max":0,"notas":""},
      {"concepto":"Comidas","ciudad":"","categoria":"food","min":0,"max":0,"notas":""},
      {"concepto":"Desplazamiento","ciudad":"origen → destino","categoria":"transport","min":0,"max":0,"notas":""},
      {"concepto":"Actividades","ciudad":"","categoria":"activity","min":0,"max":0,"notas":""}
    ]
  }
}

REGLAS del presupuesto: genera una LÍNEA por cada CONCEPTO y CIUDAD (Hotel Ciudad 1 entre 100 y 200, Comidas Ciudad 1 entre 50 y 100, Desplazamiento Ciudad 1 → Ciudad 2 = 120, etc.). Los transportes intercludades van con categoria "transport" y "ciudad" con formato "Origen → Destino". No agrupes conceptos globales, hazlos por ciudad.

Datos del usuario:
{{input}}
$prompt$ WHERE module = 'viajes';
