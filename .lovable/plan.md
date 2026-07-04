# Generador inteligente de rutas de viaje

Nuevo módulo end-to-end: filtros → prompt al AI Hub (módulo `viajes`) → propuesta editable → guardar / exportar PDF/Word / materializar como viaje real con ciudades, lugares, hoteles y transportes.

## 1. Modelo de datos (migración Supabase)

Reutilizo las tablas existentes (`trips`, `cities`, `places`, `hotels`) añadiendo columnas nuevas, y creo lo que falta.

**Ampliar `trips`** (añadir columnas si no existen):
`zona_geografica`, `numero_dias`, `numero_viajeros`, `presupuesto_usuario`, `presupuesto_estimado`, `diferencia_presupuesto`, `moneda`, `medio_transporte_principal`, `estado`, `propuesta_ia_texto`, `propuesta_ia_json` (jsonb), `fecha_generacion`, `observaciones`.

**Ampliar `trip_cities`** (relación viaje↔ciudad ya existe): añadir `orden_visita`, `dias_estancia`, `fecha_llegada`, `fecha_salida`, `es_solicitada_usuario`, `es_sugerida_ia`, `es_pivote`, `tipo_alojamiento` (enum), `tiene_alojamiento_propio`, `coste_estimado`, `clima_esperado`, `moneda`, `observaciones`.

**Ampliar `places`**: `prioridad`, `dia_recomendado`, `duracion_estimada_min`, `coste_estimado`, `requiere_reserva`.

**Ampliar `hotels`**: `zona_recomendada`, `numero_noches`, `enlace_busqueda_booking`, `localizador_reserva`, `estado_reserva`.

**Nueva tabla `transports`**:
```
id, trip_id, city_origen_id, city_destino_id, nombre_ciudad_origen,
nombre_ciudad_destino, fecha_transporte, tipo_transporte, compania_operadora,
identificador (vuelo/tren/bus), horario_salida, lugar_salida, horario_llegada,
lugar_llegada, duracion_estimada_min, coste_estimado, moneda,
localizador_reserva, enlace_reserva, estado_reserva, observaciones,
created_by, created_at, updated_at
```
+ enums `tipo_transporte`, `estado_reserva`, `tipo_alojamiento`.
+ RLS: dueño del `trip` gestiona; lectura pública si `trip.visibility='public'`.
+ GRANT authenticated / service_role (+ anon SELECT).

**Prompt "viajes" en `ai_prompts`**: insertar registro con `module='viajes'` y plantilla que produce dos bloques (texto narrativo + JSON `{ viaje, ciudades, lugares_interes, hoteles, transportes, presupuesto }`).

## 2. Backend / lógica

- `src/lib/trip-generator.functions.ts` (createServerFn + `requireSupabaseAuth`):
  - `generateTripProposal({ filtros })` → construye prompt, llama al gateway AI (reutilizando `createLovableAiGatewayProvider` con la key del connector `chatgpt`/`gemini` del AI Hub si existe, o `LOVABLE_API_KEY`), devuelve `{ texto, json }`.
  - `materializeTrip({ tripDraft })` → inserta `trip` + `cities` (busca/crea), `trip_cities`, `places`, `hotels`, `transports` en una sola llamada transaccional (RPC o secuencial con rollback manual).
- Reutilizar `useAIManager().runModule({ module: 'viajes', input })` desde el cliente cuando haya conexión activa; fallback al server-fn.

## 3. UI — `/trip-generator` (ruta `_authenticated/trip-generator.tsx`)

Layout:
- **Panel filtros** (izquierda / superior):
  zona, ciudades (chips add), tipo alojamiento por ciudad + toggle "alojamiento propio → pivote", fechas o duración, transporte principal (público/propio), presupuesto, moneda (select), nº viajeros.
- **Botón "Generar propuesta con IA"** → llama al server fn.
- **Área resultado editable**:
  - Tabs: Resumen | Ciudades | Alojamientos | Transportes | Presupuesto | Mapa.
  - Resumen: textarea con narrativa editable.
  - Tablas editables (shadcn Table + inputs inline) alimentadas por el JSON.
  - Mapa: reutiliza `map.tsx` markers desde lat/lng del JSON.
  - Aviso presupuesto si `usuario < estimado`.
- **Acciones**: Regenerar · Guardar propuesta · Exportar PDF · Exportar Word · Generar viaje estructurado · Editar.

Nav: añadir "Generador IA" en `AppHeader`.

## 4. Exportación

- PDF: `jspdf` + `jspdf-autotable` (client-side, sin nueva dependencia server).
- Word: `docx` (bun add `docx`, `file-saver`).
- Ambos consumen el mismo JSON de propuesta.

## 5. Enlaces auto-generados

- Booking search: `https://www.booking.com/searchresults.html?ss={ciudad}&checkin={in}&checkout={out}&group_adults={n}`.
- Transporte: por tipo → Google Flights / Trainline / Rome2Rio search URLs.

## 6. Materializar viaje estructurado

Al pulsar "Generar viaje estructurado":
1. Crea `trip` con todos los campos + `propuesta_ia_json`.
2. Para cada ciudad JSON: `upsert` en `cities` por nombre+país (del usuario), enlaza en `trip_cities` con orden/fechas/pivote/tipo alojamiento.
3. Inserta `places`, `hotels` (salvo ciudades pivote con alojamiento propio), `transports` entre pares consecutivos.
4. Redirige a `/trips/{id}`.

## 7. Detalles técnicos

- Prompt sistema fuerza salida:
  ```
  ===NARRATIVA===
  <texto markdown>
  ===JSON===
  { ... }
  ```
  Parser separa por marcadores.
- Todos los campos IA son editables antes de materializar.
- Estado local en `useState` (propuesta), sin persistir hasta "Guardar".
- "Guardar propuesta" = crea `trip` en estado `borrador` con `propuesta_ia_json` sin explotar sub-tablas.
- "Generar viaje estructurado" = explota sub-tablas (idempotente si ya materializado: skip).

## Ficheros a crear/editar

Crear:
- `supabase/migrations/<ts>_trip_generator.sql`
- `src/lib/trip-generator.functions.ts`
- `src/lib/trip-export.ts` (PDF/Word helpers)
- `src/routes/_authenticated/trip-generator.tsx`
- `src/components/trip-generator/FiltersPanel.tsx`
- `src/components/trip-generator/ProposalTabs.tsx`
- `src/components/trip-generator/{CitiesTable,HotelsTable,TransportsTable,BudgetPanel}.tsx`

Editar:
- `src/components/AppHeader.tsx` (nav)
- `package.json` (deps: `docx`, `jspdf`, `jspdf-autotable`, `file-saver`)
- `src/integrations/supabase/types.ts` se regenera tras migración.

¿Apruebas el plan para implementar?
