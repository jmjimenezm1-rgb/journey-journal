/**
 * Categorías cerradas de restaurantes (restaurants.cuisine), en español.
 *
 * El valor guardado en base de datos es el texto español tal cual.
 * Los valores antiguos de texto libre se normalizan a una de las 22
 * categorías al mostrar, importar o guardar; lo no reconocido cae
 * en «Otro» (José reclasifica los restaurantes actuales a mano).
 */
export const RESTAURANT_CATEGORIES = [
  "Café",
  "Carnes y asadores",
  "China",
  "Española regional",
  "Gastrobar",
  "India",
  "Internacional y fusión",
  "Italiana",
  "Japonesa",
  "Local y tradicional",
  "Mariscos",
  "Mercado",
  "Mexicana",
  "Ocio nocturno",
  "Portuguesa",
  "Otro",
  "Tapas y pintxos",
  "Vasca",
  "Heladería",
  "Peruana",
  "Árabe",
  "Comida rápida",
] as const;

export type RestaurantCategory = (typeof RESTAURANT_CATEGORIES)[number];

export const DEFAULT_RESTAURANT_CATEGORY: RestaurantCategory = "Otro";

/** Equivalencias de valores antiguos conocidos → categoría nueva. */
const LEGACY_RESTAURANT_CATEGORY_MAP: Record<string, RestaurantCategory> = {
  other: "Otro",
  otros: "Otro",
  otro: "Otro",
  nightlife: "Ocio nocturno",
  "ocio nocturno": "Ocio nocturno",
  cafe: "Café",
  cafeteria: "Café",
  "internacional / cafe": "Café",
  "carnes y asados": "Carnes y asadores",
  "carnes y asadores": "Carnes y asadores",
  carne: "Carnes y asadores",
  asador: "Carnes y asadores",
  "asador castellano": "Carnes y asadores",
  "cocina local y parrilla": "Carnes y asadores",
  china: "China",
  chino: "China",
  "espanola regional": "Española regional",
  espanola: "Española regional",
  "catalana tradicional": "Española regional",
  catalana: "Española regional",
  navarra: "Española regional",
  "vanguardia navarra": "Española regional",
  "castellana creativa": "Española regional",
  castellana: "Española regional",
  gastrobar: "Gastrobar",
  india: "India",
  "cocina india": "India",
  "internacional y fusion": "Internacional y fusión",
  internacional: "Internacional y fusión",
  fusion: "Internacional y fusión",
  "gourmet variada": "Internacional y fusión",
  italiana: "Italiana",
  italiano: "Italiana",
  pisana: "Italiana",
  pizzerias: "Italiana",
  pizzeria: "Italiana",
  pizza: "Italiana",
  japonesa: "Japonesa",
  japones: "Japonesa",
  sushi: "Japonesa",
  "local y tradicional": "Local y tradicional",
  "cocina local": "Local y tradicional",
  local: "Local y tradicional",
  tradicional: "Local y tradicional",
  regional: "Local y tradicional",
  "cocina local / pub": "Local y tradicional",
  mariscos: "Mariscos",
  "mariscos frescos": "Mariscos",
  marisqueria: "Mariscos",
  pescado: "Mariscos",
  mercado: "Mercado",
  "local del mercado": "Mercado",
  "mercado / cocina local / gastrobar": "Mercado",
  mexicana: "Mexicana",
  mexicano: "Mexicana",
  "mexicana contemporanea": "Mexicana",
  poblana: "Mexicana",
  portuguesa: "Portuguesa",
  portugues: "Portuguesa",
  "portuguesa tradicional": "Portuguesa",
  "fusion portuguesa": "Portuguesa",
  "tapas y pintxos": "Tapas y pintxos",
  tapeo: "Tapas y pintxos",
  tapas: "Tapas y pintxos",
  pintxos: "Tapas y pintxos",
  "especialidad champinon": "Tapas y pintxos",
  vasca: "Vasca",
  heladeria: "Heladería",
  peruana: "Peruana",
  peruano: "Peruana",
  arabe: "Árabe",
  kebab: "Árabe",
  "comida rapida": "Comida rápida",
  hamburgueserias: "Comida rápida",
  hamburgueseria: "Comida rápida",
  hamburguesas: "Comida rápida",
};

function fold(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Normaliza cualquier valor (nuevo, antiguo o libre) a una de las 22
 * categorías. Sin acentos ni mayúsculas; lo no reconocido → «Otro».
 */
export function normalizeRestaurantCategory(
  value: string | null | undefined,
): RestaurantCategory {
  if (!value || !value.trim()) return DEFAULT_RESTAURANT_CATEGORY;
  const exact = RESTAURANT_CATEGORIES.find((c) => c === value.trim());
  if (exact) return exact;
  const folded = fold(value);
  const byFold = RESTAURANT_CATEGORIES.find((c) => fold(c) === folded);
  if (byFold) return byFold;
  const legacy = LEGACY_RESTAURANT_CATEGORY_MAP[folded];
  if (legacy) return legacy;
  // Valores descriptivos antiguos («vasca moderna», «pintxos de autor»…).
  if (folded.includes("vasca") || folded.includes("vasco")) return "Vasca";
  if (folded.includes("pintxo") || folded.includes("tapa")) return "Tapas y pintxos";
  if (folded.includes("mexican") || folded.includes("poblana")) return "Mexicana";
  if (folded.includes("portugues")) return "Portuguesa";
  if (folded.includes("italian") || folded.includes("pisana")) return "Italiana";
  if (folded.includes("marisco") || folded.includes("marisqueria")) return "Mariscos";
  if (folded.includes("india")) return "India";
  if (folded.includes("japones") || folded.includes("sushi")) return "Japonesa";
  if (folded.includes("china") || folded.includes("chino")) return "China";
  if (folded.includes("peruan")) return "Peruana";
  if (folded.includes("arabe") || folded.includes("kebab")) return "Árabe";
  if (folded.includes("heladeria") || folded.includes("helado")) return "Heladería";
  if (folded.includes("gastrobar")) return "Gastrobar";
  if (folded.includes("mercado")) return "Mercado";
  if (folded.includes("asador") || folded.includes("parrilla") || folded.includes("carne"))
    return "Carnes y asadores";
  if (folded.includes("cafe")) return "Café";
  if (
    folded.includes("catalana") ||
    folded.includes("navarra") ||
    folded.includes("castellana") ||
    folded.includes("espanola")
  )
    return "Española regional";
  if (folded.includes("fusion") || folded.includes("internacional"))
    return "Internacional y fusión";
  if (folded.includes("local") || folded.includes("tradicional"))
    return "Local y tradicional";
  return DEFAULT_RESTAURANT_CATEGORY;
}

/** Etiqueta para mostrar: siempre una de las 22 categorías. */
export function restaurantCategoryLabel(
  value: string | null | undefined,
): RestaurantCategory {
  return normalizeRestaurantCategory(value);
}
