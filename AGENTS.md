# Project architecture rules

- Country map labels use one shared Google Maps overlay, measured label bounds and outward continental placement with screen-space collision avoidance and connected geographic anchors; this keeps labels readable without changing their true locations.
- PDF Instagram photos are fetched by a narrowly validated server function and inserted only into the cloned print view, with text-only fallback; browser embed iframes cannot be captured safely.
