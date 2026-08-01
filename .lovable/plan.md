## Objetivo

Añadir un apartado **Rutas** dentro de la ficha de ciudad y conectar las rutas y los viajes manuales con el generador de viajes.

Es un bloque grande; lo propongo en 3 fases para poder validar cada una.

---

## Fase 1 — Apartado "Rutas" en la ciudad

**Datos (nuevas tablas)**
- `city_routes`: ciudad, viaje opcional, título, número de días, notas, si fue generada por IA, visibilidad.
- `city_route_days`: día (1, 2, 3…) dentro de una ruta, con título y notas.
- `city_route_stops`: parada de un día — referencia a un lugar, restaurante u hotel ya existente, orden de visita, duración en minutos, coste estimado y comentario.

Acceso: el dueño de la ciudad gestiona todo; si la ciudad es pública, las rutas públicas se ven sin iniciar sesión (igual que lugares/restaurantes/hoteles hoy).

**Interfaz**
- Nueva columna "Rutas" junto a Lugares, Restaurantes y Hoteles en `/cities/:id`.
- Cada ruta se muestra como tarjeta: titular + bloques Día 1, Día 2… con la lista ordenada de paradas y el tiempo de visita de cada una.
- Iconos por tarjeta:
  1. **Mapa** — abre Google Maps con las paradas numeradas en orden de visita (direcciones multi-punto).
  2. **Detalle** — despliega lugares/restaurantes/hoteles en orden con el mismo formato de tarjeta que ya usa la app.
  3. **Editar** — reordenar paradas (subir/bajar), borrar y añadir manualmente desde los elementos ya dados de alta.
  4. **PDF** — exporta la ruta con toda la información: descripción, horario, tiempo de visita, coste, enlace a Google Maps y totales por día.
  5. **Borrar** — elimina la ruta.
- Botón "Nueva ruta" con dos opciones: **manual** (selección de lugares/restaurantes/hoteles existentes) y **automática (IA)**.

## Fase 2 — Rutas asistidas por IA

- Nuevo prompt `rutas` en el AI Hub (editable como el resto).
- **Generación automática**: parámetros = nº de días y un check "usar solo lugares ya dados de alta" / "permitir proponer lugares nuevos". Devuelve una ruta por día, agrupando por proximidad geográfica y relevancia. Si se permiten lugares nuevos, se dan de alta en la ciudad (lugares, restaurantes, hoteles) antes de crear las paradas.
- **Optimizar ruta existente**: reordena las paradas de una ruta ya creada según tiempo asignado y proximidad; si se piden varios días, reparte en tantas rutas/días como corresponda e incluye propuestas de comida y cena.
- Toda la IA pasa por `runModule` del AI Hub, como el resto de la app.

## Fase 3 — Generador de viajes

- **Usar rutas existentes**: check en los filtros para que el generador incorpore las rutas ya creadas de las ciudades seleccionadas y las respete al planificar los días.
- **Ciudades abiertas o restringidas**: check "restringir a las ciudades seleccionadas" vs "permitir que la IA proponga ciudades nuevas".
- **Guardar con sincronización**: si el viaje ya se materializó como viaje estructurado, al guardar se ofrece además volcar los cambios al viaje estructurado.
- **Regenerar solo lo nuevo**: acción que detecta ciudades/lugares añadidos y solo genera para ellos (lugares, alojamiento, transportes) recalculando el presupuesto, dejando el resto intacto.
- **Desde un viaje manual**: botón "Planificar con IA" en la ficha de un viaje creado a mano, que carga sus ciudades/fechas/presupuesto en el generador para completar transportes, alojamiento y presupuesto, pudiendo añadir o quitar ciudades y sitios.

---

## Detalles técnicos

- Migración con `GRANT` + RLS por tabla; lectura pública condicionada a la visibilidad de la ciudad.
- PDF de ruta reutilizando el generador ya existente en `src/lib/trip-export.ts`.
- Enlace de mapa: `https://www.google.com/maps/dir/?api=1&origin=…&waypoints=…&destination=…` usando `google_place_id` cuando esté disponible y coordenadas si no.
- Componentes nuevos en `src/components/city-routes/` para no engordar `cities.$id.tsx`.
- El generador de viajes seguirá guardando la propuesta en `trips.propuesta_ia_json`, añadiendo las rutas al JSON para el modo "regenerar solo lo nuevo".
