/**
 * Categorías de lugares (places.category), en español.
 *
 * El valor guardado en base de datos es el texto español tal cual.
 * Mientras se actualizan los datos antiguos, los valores en inglés que
 * aún queden en BD se traducen solo al mostrar/filtrar mediante
 * LEGACY_PLACE_CATEGORY_MAP; los selectores solo ofrecen los nuevos.
 */
export const PLACE_CATEGORIES = [
  "Aeropuerto",
  "Comercio",
  "Estación",
  "Mercado",
  "Mirador",
  "Monumento",
  "Museo",
  "Naturaleza",
  "Ocio nocturno",
  "Otro",
  "Parque",
  "Playa",
  "Templos",
  "Zona arqueológica",
  "Paseos y plazas",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export const DEFAULT_PLACE_CATEGORY: PlaceCategory = "Otro";

/** Equivalencias de solo lectura: valor antiguo en inglés → categoría nueva. */
export const LEGACY_PLACE_CATEGORY_MAP: Record<string, PlaceCategory> = {
  monument: "Monumento",
  museum: "Museo",
  viewpoint: "Mirador",
  park: "Parque",
  beach: "Playa",
  market: "Mercado",
  nightlife: "Ocio nocturno",
  shop: "Comercio",
  experience: "Otro",
  other: "Otro",
  // Sinónimos frecuentes en la columna libre `categoria` / importaciones.
  aeropuerto: "Aeropuerto",
  comercio: "Comercio",
  tienda: "Comercio",
  estacion: "Estación",
  mercado: "Mercado",
  mirador: "Mirador",
  monumento: "Monumento",
  museo: "Museo",
  naturaleza: "Naturaleza",
  "ocio nocturno": "Ocio nocturno",
  otro: "Otro",
  otros: "Otro",
  parque: "Parque",
  playa: "Playa",
  templo: "Templos",
  templos: "Templos",
  "zona arqueologica": "Zona arqueológica",
  "paseos y plazas": "Paseos y plazas",
  plaza: "Paseos y plazas",
  paseo: "Paseos y plazas",
};

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Normaliza cualquier valor guardado (nuevo, antiguo en inglés o sinónimo)
 * a una de las 15 categorías. Devuelve null si no se reconoce.
 */
export function normalizePlaceCategory(
  value: string | null | undefined,
): PlaceCategory | null {
  if (!value) return null;
  const exact = PLACE_CATEGORIES.find((c) => c === value.trim());
  if (exact) return exact;
  return LEGACY_PLACE_CATEGORY_MAP[fold(value)] ?? null;
}

/** Etiqueta para mostrar: categoría nueva, o el texto original si es libre. */
export function placeCategoryLabel(
  value: string | null | undefined,
): string {
  if (!value) return DEFAULT_PLACE_CATEGORY;
  return normalizePlaceCategory(value) ?? value.trim();
}

/** Categoría válida para guardar; lo no reconocido cae en «Otro». */
export function toPlaceCategory(
  value: string | null | undefined,
): PlaceCategory {
  return normalizePlaceCategory(value) ?? DEFAULT_PLACE_CATEGORY;
}
