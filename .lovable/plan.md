## Alcance

1. Buscar sitios en Google Places (New) desde la app y guardarlos con el enlace de Google Maps.
2. Nueva opción "Añadir desde Google Maps" para ciudades, lugares, hoteles y restaurantes.
3. Edición completa de lugares/hoteles/restaurantes (ubicación, descripción, calificación, resto de parámetros).
4. Importar enlaces de Instagram (post/reel) y asociarlos a viajes o ciudades, mostrando el embed oficial.
5. Marcar una foto favorita como portada de la ciudad y del viaje (paridad con el mecanismo actual de viajes; ampliar a ciudades).

## Datos (migración)

Añadir columnas donde faltan y una tabla para embeds de Instagram:

- `cities`, `places`, `hotels`, `restaurants`, `trips`:
  - `google_place_id text`, `google_maps_url text`, `google_rating numeric`, `address text`, `phone text`, `website text`.
  - (Muchos ya existen para places/hotels/restaurants; añadir solo los que falten y `google_maps_url`, `google_place_id`.)
- `photos`:
  - `is_cover boolean not null default false` (ya se usa la lógica de "favorita" para portada del viaje; formalizarlo y permitir portada por viaje **y** por ciudad — una portada por `(trip_id)` y otra por `(city_id)`, garantizada por índices únicos parciales `where is_cover`).
- Nueva tabla `instagram_embeds`:
  - `user_id uuid`, `url text`, `trip_id uuid nullable`, `city_id uuid nullable`, `caption text`, `visibility public.visibility default 'private'`.
  - GRANTs + RLS con la misma política que fotos (dueño + acceso compartido + público si `visibility='public'`).

## Google Places (New) via connector gateway

Server function `searchPlaces({ query, locationBias? })` → `POST places/v1/places:searchText` con `X-Goog-FieldMask` (`places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.internationalPhoneNumber,places.websiteUri,places.primaryType,places.types`).

Server function `getPlaceDetails({ placeId })` → `GET places/v1/places/{placeId}` con FieldMask completo. Usada tras seleccionar un resultado para hidratar el formulario.

## UI

- Componente reutilizable `<GooglePlacePicker />`: input con debounce → llama `searchPlaces` → muestra resultados con nombre + dirección → al elegir uno, hidrata el formulario padre con los datos + `google_place_id` + `google_maps_url`.
- Integrado en los diálogos de creación/edición de:
  - `cities` (nueva ciudad y edición)
  - `places`, `hotels`, `restaurants` dentro de la ficha de ciudad
  - En el listado de trips: dejar como está (la ciudad ya tiene el picker).
- Añadir/ampliar diálogos de edición para `places`, `hotels`, `restaurants` con todos los campos (nombre, categoría, dirección, teléfono, web, rating personal, rating Google, notas, coordenadas, `visited`, `visibility`, `relevance`, enlace de Google Maps).
- En el detalle de ciudad, cada tarjeta de place/hotel/restaurant → botón lápiz que abre el diálogo de edición.
- Enlace "Ver en Google Maps" cuando `google_maps_url` existe.

## Instagram

- Sección "Instagram" en el detalle de viaje y de ciudad: input para pegar URL + botón "Añadir", lista con embeds usando `<blockquote class="instagram-media">` y el script oficial `//www.instagram.com/embed.js` cargado una sola vez.
- Botón para eliminar. Selector de visibilidad público/privado en cada uno.
- Validación de URL (solo `instagram.com/p/...` o `/reel/...`).

## Portadas

- Ampliar el mecanismo actual de "foto favorita = portada del viaje" a las ciudades: en la galería de la ficha de ciudad, botón estrella que marca `is_cover=true` sobre la foto (única por ciudad). El `cover_url` de la ciudad pasa a resolverse como: `cover_url` manual > foto marcada `is_cover`.
- El código actual de trips que usa "favorite" se refactoriza para usar `is_cover` de forma explícita (una sola por `trip_id`).

## Detalles técnicos

- Añadir `VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY` ya existe; las llamadas a Places van por el gateway server-side (no exponer clave del navegador para Places Text Search).
- Server fns nuevas en `src/lib/places.functions.ts` con `requireSupabaseAuth`.
- `<GooglePlacePicker />` en `src/components/GooglePlacePicker.tsx`.
- `<InstagramEmbeds />` en `src/components/InstagramEmbeds.tsx` con carga perezosa del script de Instagram.
- Nuevos diálogos de edición: `EditPlaceDialog`, `EditHotelDialog`, `EditRestaurantDialog`, y ampliar `EditCityDialog` para incluir el picker.
- Mapamundi: si un lugar/ciudad tiene `google_maps_url`, el InfoWindow incluye enlace directo.

## Fuera de alcance

- Descargar imágenes de Instagram (bloqueado por su TOS).
- Editar los valores fijos de la escala de relevancia.
- Búsqueda de ubicaciones directamente sobre un mapa arrastrable (usamos búsqueda por texto + selección; se puede añadir después).
