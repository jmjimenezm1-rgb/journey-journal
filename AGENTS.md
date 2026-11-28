# Project architecture rules

- Country map labels use one shared Google Maps overlay, measured label bounds and outward continental placement with screen-space collision avoidance and connected geographic anchors; this keeps labels readable without changing their true locations.
- PDF Instagram photos are fetched by a narrowly validated server function and inserted only into the cloned print view, with text-only fallback; browser embed iframes cannot be captured safely.
- Page PDFs rasterize a print clone, keep indivisible blocks and rendered text lines across page cuts, and replace profile form controls with visible text; this prevents clipped lines and unreadable native inputs.
- Map screens migrated off Google use Leaflet with OpenStreetMap raster tiles loaded via dynamic import; free and keyless, avoiding Maps billing.
