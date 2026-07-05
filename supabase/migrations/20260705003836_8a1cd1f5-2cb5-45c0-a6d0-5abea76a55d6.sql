
-- Trips: origen / destino
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS ciudad_origen text,
  ADD COLUMN IF NOT EXISTS ciudad_destino text,
  ADD COLUMN IF NOT EXISTS origen_igual_destino boolean DEFAULT false;

-- Places: motivo / horario / categoria / google_maps_url ya existe
ALTER TABLE public.places
  ADD COLUMN IF NOT EXISTS motivo_visita text,
  ADD COLUMN IF NOT EXISTS horario_visita text,
  ADD COLUMN IF NOT EXISTS categoria text;

-- Restaurants: link a trip + campos IA
ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS trip_id uuid REFERENCES public.trips(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS motivo_visita text,
  ADD COLUMN IF NOT EXISTS horario text,
  ADD COLUMN IF NOT EXISTS coste_estimado numeric;

-- Lectura pública de restaurantes cuando el viaje/ciudad asociado sea público
DROP POLICY IF EXISTS "restaurants public read" ON public.restaurants;
CREATE POLICY "restaurants public read" ON public.restaurants FOR SELECT TO anon, authenticated
  USING (
    visibility = 'public'
    OR EXISTS (SELECT 1 FROM public.trips t WHERE t.id = trip_id AND t.visibility = 'public')
    OR EXISTS (SELECT 1 FROM public.cities c WHERE c.id = city_id AND c.visibility = 'public')
  );
GRANT SELECT ON public.restaurants TO anon;

-- Actualiza prompt viajes
UPDATE public.ai_prompts
SET body = 'Eres un experto planificador de viajes. Recibirás filtros del usuario. Devuelve EXACTAMENTE dos bloques separados por marcadores:

===NARRATIVA===
<propuesta detallada del viaje en markdown: resumen, ciudad de origen, ciudad de destino, ciudades intermedias en orden geográfico óptimo (ruta más eficiente), justificación del orden, distribución por días, lugares de interés (mínimo 10 por ciudad), restaurantes recomendados (mínimo 3 por ciudad), hoteles reales (mínimo 3 por ciudad), transportes entre ciudades, presupuesto, clima, moneda y consejos>

===JSON===
{
  "viaje": {"nombre":"","descripcion":"","zona_geografica":"","ciudad_origen":"","ciudad_destino":"","origen_igual_destino":false,"numero_dias":0,"numero_viajeros":0,"presupuesto_estimado":0,"moneda":"EUR","medio_transporte_principal":"public"},
  "ciudades": [{"nombre":"","pais":"","orden":1,"dias":0,"fecha_llegada":null,"fecha_salida":null,"es_pivote":false,"tipo_alojamiento":"hotel","tiene_alojamiento_propio":false,"coste_estimado":0,"clima":"","lat":0,"lng":0}],
  "lugares_interes": [{"ciudad":"","nombre":"","categoria":"","descripcion":"","motivo_visita":"","horario_visita":"","prioridad":1,"dia":1,"duracion_min":60,"coste":0,"lat":0,"lng":0,"google_maps_url":""}],
  "restaurantes": [{"ciudad":"","nombre":"","cocina":"","descripcion":"","motivo_visita":"","horario":"","precio":"","coste_estimado":0,"direccion":"","lat":0,"lng":0,"google_maps_url":"","web":""}],
  "hoteles": [{"ciudad":"","nombre":"","zona":"","checkin":null,"checkout":null,"noches":0,"coste":0,"web":"","direccion":"","lat":0,"lng":0,"google_maps_url":""}],
  "transportes": [{"origen":"","destino":"","fecha":null,"tipo":"train","compania":"","salida":"","llegada":"","duracion_min":0,"coste":0}],
  "presupuesto": {"total_estimado":0, "por_bloque":{"alojamiento":0,"transporte":0,"comida":0,"actividades":0,"otros":0}}
}

REGLAS OBLIGATORIAS:
- Incluye SIEMPRE al menos 10 lugares_interes por cada ciudad a visitar.
- Incluye SIEMPRE al menos 3 restaurantes reales por cada ciudad, con motivo por el que ir.
- Incluye SIEMPRE al menos 3 hoteles reales por cada ciudad, salvo ciudades pivote con alojamiento propio.
- Rellena google_maps_url con una URL real de Google Maps al lugar (https://www.google.com/maps/search/?api=1&query=...) y añade lat/lng aproximadas si las conoces.
- Ordena las ciudades por proximidad geográfica formando la ruta óptima entre ciudad_origen y ciudad_destino.
- Si origen_igual_destino es true, la ruta debe terminar en la ciudad de origen.
- Genera transportes entre cada par de ciudades consecutivas y desde/hacia origen y destino.
- Si falta duración, propón la óptima. Si falta presupuesto, estíma uno.

Los filtros del usuario son:
{{input}}',
    updated_at = now()
WHERE module = 'viajes';
