## Objetivo

Cuatro mejoras agrupadas:

1. Permitir ver el detalle de un viaje o ciudad sin estar logado.
2. Añadir una categoría de relevancia a viajes, ciudades, restaurantes, hoteles y lugares (no a fotos), con 5 valores fijos y orden definido.
3. Hacer que los marcadores del mapa enlacen con la ficha de la ciudad correspondiente.
4. Acceder a un mapamundi filtrado desde un viaje (solo sus ciudades) o desde una ciudad (solo sus lugares).

## 1. Categoría de relevancia

Valores fijos (enum `relevance`):

1. `imprescindible` — Imprescindible
2. `muy_interesante` — Muy interesante
3. `interesante` — Interesante
4. `recomendable` — No tan conocido pero recomendable
5. `otros` — Otros (valor por defecto)

Migración:

- Crear enum `public.relevance`.
- Añadir columna `relevance public.relevance not null default 'otros'` a `trips`, `cities`, `restaurants`, `hotels`, `places`.
- Conceder `GRANT SELECT` ya existe; no cambia.

UI:

- En el formulario de creación/edición de cada tipo, añadir un `Select` con los 5 valores.
- En los listados (privados y públicos `/explore/*`), agrupar por categoría y mostrar en el orden indicado, con cabeceras (acordeón o secciones).

## 2. Vistas públicas de detalle

Nuevas rutas top-level (SSR off, sin gate):

- `src/routes/explore.trips.$id.tsx` — ficha de viaje público (descripción, fechas, países, ciudades enlazadas, fotos públicas).
- `src/routes/explore.cities.$id.tsx` — ficha de ciudad pública (descripción, datos, lugares/restaurantes/hoteles públicos agrupados por relevancia, fotos públicas).

Reglas:

- Cada consulta filtra por `visibility = 'public'`. Si no es público o no existe → 404.
- Las tarjetas de `/explore/trips` y `/explore/cities` se vuelven enlaces `<Link>` a estas rutas.
- En `index.tsx`, los enlaces ya van a `/explore/*`; sin cambios.

## 3. Mapa con marcadores enlazados

En `/explore/map` y `/_authenticated/map`:

- Añadir `click listener` al `google.maps.Marker` de ciudad → navegar a `/explore/cities/$id` (público) o `/cities/$id` (privado).

## 4. Mapas filtrados desde viaje/ciudad

Dos rutas nuevas privadas + sus equivalentes públicas:

- `/_authenticated/trips/$id/map` y `/explore/trips/$id/map` — solo ciudades del viaje (vía `trip_cities`).
- `/_authenticated/cities/$id/map` y `/explore/cities/$id/map` — solo lugares/restaurantes/hoteles de esa ciudad con `lat/lng`.

Botón "Ver en mapa" en las vistas de detalle de viaje y ciudad (privadas y públicas).

## Detalles técnicos

- Migración única que crea el enum y altera las 5 tablas.
- Tras la migración, regenerar tipos (auto). Actualizar formularios en `src/routes/_authenticated/trips.$id.tsx`, `cities.$id.tsx`, `trips.index.tsx`, `cities.index.tsx`, y los formularios de restaurantes/hoteles/places donde existan.
- Helper de orden y etiquetas de relevancia en `src/lib/relevance.ts` (constante `RELEVANCE_ORDER` y `RELEVANCE_LABEL`).
- Reutilizar `HeicImage` en las nuevas rutas públicas.
- Las rutas `/explore/*` no requieren cambios de RLS — las policies actuales ya permiten `SELECT` a `anon` cuando `visibility = 'public'`.

## Fuera de alcance

- Editar los valores de la categoría (queda fijo).
- Añadir relevancia a fotos.
- Cambiar el flujo de creación de relaciones trip↔city.
