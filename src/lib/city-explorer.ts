/**
 * City Explorer AI — catálogo de consultas.
 *
 * El código original del módulo (repositorio privado city-explorer-ai) no está
 * accesible, por lo que cada consulta se registra en la tabla `ai_prompts`
 * con el NOMBRE de la consulta como cuerpo del prompt, para poder sustituirlo
 * manualmente por el prompt completo desde el AI Hub.
 */

export interface CityQuery {
  id: string;
  /** Módulo con el que se busca el prompt en `ai_prompts.module`. */
  module: string;
  title: string;
  description: string;
  /** Requiere elegir tipo de comida antes de ejecutarse. */
  needsCuisine?: boolean;
  /** Requiere indicar origen y destino antes de ejecutarse. */
  needsRoute?: boolean;
}

/** Módulo usado para obtener los barrios / zonas de la ciudad. */
export const ZONES_MODULE = "city-explorer.barrios";

export const CUISINE_OPTIONS = [
  "Española",
  "Italiana",
  "China",
  "Japonesa",
  "Peruana",
  "Pizzerías",
  "Hamburgueserías",
  "Kebab",
  "Comida rápida",
  "Carne",
  "Pescado",
  "Otros",
] as const;

/** Extrae una lista de nombres de barrios/zonas de la respuesta de la IA. */
export function zonesFromResponse(raw: string): string[] {
  const { visible, data } = extractHiddenJson(raw);
  const out: string[] = [];
  const pushName = (v: any) => {
    const name = typeof v === "string" ? v : typeof v?.name === "string" ? v.name : typeof v?.nombre === "string" ? v.nombre : null;
    if (name && name.trim()) out.push(name.trim());
  };
  for (const entry of data) {
    if (Array.isArray(entry)) entry.forEach(pushName);
    else if (Array.isArray(entry?.zonas)) entry.zonas.forEach(pushName);
    else if (Array.isArray(entry?.barrios)) entry.barrios.forEach(pushName);
    else if (Array.isArray(entry?.zones)) entry.zones.forEach(pushName);
    else pushName(entry);
  }
  if (out.length === 0) {
    visible
      .split("\n")
      .map((l) => l.replace(/^[\s*\-•\d.)]+/, "").trim())
      .filter((l) => l.length > 1 && l.length < 60)
      .forEach((l) => out.push(l));
  }
  return Array.from(new Set(out)).slice(0, 40);
}

export const CITY_QUERIES: CityQuery[] = [
  { id: "que-ver", module: "city-explorer.que-ver", title: "Qué ver", description: "Lugares imprescindibles y monumentos destacados." },
  { id: "historia", module: "city-explorer.historia", title: "Historia", description: "Origen y momentos clave de la ciudad." },
  { id: "gastronomia", module: "city-explorer.gastronomia", title: "Gastronomía", description: "Platos típicos y dónde probarlos." },
  { id: "cultura", module: "city-explorer.cultura", title: "Cultura y costumbres", description: "Tradiciones, fiestas y vida local." },
  { id: "transporte", module: "city-explorer.transporte", title: "Cómo moverse", description: "Transporte público, tarjetas y consejos." },
  { id: "alojamiento", module: "city-explorer.alojamiento", title: "Dónde alojarse", description: "Zonas recomendadas según perfil de viaje." },
  { id: "presupuesto", module: "city-explorer.presupuesto", title: "Presupuesto", description: "Costes medios de comida, transporte y entradas." },
  { id: "mejor-epoca", module: "city-explorer.mejor-epoca", title: "Mejor época", description: "Clima, temporadas y eventos por mes." },
  { id: "seguridad", module: "city-explorer.seguridad", title: "Seguridad y salud", description: "Zonas a evitar y recomendaciones prácticas." },
  { id: "curiosidades", module: "city-explorer.curiosidades", title: "Curiosidades", description: "Datos poco conocidos y anécdotas." },
  { id: "excursiones", module: "city-explorer.excursiones", title: "Excursiones cercanas", description: "Escapadas de un día desde la ciudad." },
  { id: "itinerario", module: "city-explorer.itinerario", title: "Itinerario sugerido", description: "Propuesta día a día equilibrada." },
  { id: "transporte-urbano", module: "city-explorer.transporte-urbano", title: "Transporte urbano", description: "Cómo ir de un origen a un destino en transporte público.", needsRoute: true },
  { id: "restaurantes", module: "city-explorer.restaurantes", title: "Restaurantes", description: "Recomendaciones según el tipo de comida elegido.", needsCuisine: true },
];

/** Prompt de reserva usado si aún no existe registro en `ai_prompts`. */
export function fallbackPromptFor(q: CityQuery) {
  return `${q.title}\n\n{{input}}`;
}

/** Instrucción añadida a cada consulta para obtener datos de mapa en segundo plano. */
export const MAP_JSON_INSTRUCTION = `Al final de la respuesta añade un bloque de código \`\`\`json con la forma {"places":[{"name":"...","description":"...","address":"...","google_maps_url":"https://www.google.com/maps/...","google_rating":4.5,"phone":"...","lat":0,"lng":0}]} con los lugares citados y sus datos reales. Incluye descripción, dirección física, enlace de Google Maps, valoración de Google y teléfono cuando estén disponibles; si no conoces un dato, usa null. Ese bloque es de uso interno: no lo menciones ni lo describas en el texto.`;

/** Instrucciones adicionales para evitar marcadores desplazados en las consultas de lugares. */
export const PRECISE_LOCATION_INSTRUCTION = `Para cada lugar incluido en el bloque JSON, verifica primero que pertenece a la ciudad y pais consultados. Las coordenadas lat y lng deben ser coordenadas geograficas WGS84 en grados decimales, con latitud entre -90 y 90 y longitud entre -180 y 180, tomadas del punto exacto del lugar (entrada, monumento o establecimiento), nunca del centro de la ciudad, del barrio, de otro lugar con nombre parecido ni de una estimacion. Comprueba que la direccion, el nombre y las coordenadas corresponden al mismo sitio. Incluye el enlace directo de Google Maps o el identificador del lugar cuando este disponible. Si no puedes confirmar con precision la ubicacion, conserva el lugar en el texto pero usa null para lat y lng y no lo incluyas como punto geolocalizado.`;

export interface HiddenJsonResult {
  /** Texto visible, sin los bloques JSON internos. */
  visible: string;
  /** Objetos JSON extraídos (uso interno). */
  data: any[];
}

/** Separa los bloques JSON del texto para no mostrarlos en pantalla. */
export function extractHiddenJson(raw: string): HiddenJsonResult {
  const data: any[] = [];
  const visible = raw
    .replace(/```(?:json|JSON)?\s*([\s\S]*?)```/g, (match, body) => {
      const trimmed = String(body).trim();
      if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return match;
      try {
        data.push(JSON.parse(trimmed));
        return "";
      } catch {
        return "";
      }
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { visible, data };
}

export interface ExtractedPlace {
  name: string;
  description?: string;
  address?: string;
  google_maps_url?: string;
  google_rating?: number;
  phone?: string;
  lat: number;
  lng: number;
}

/** Obtiene los lugares geolocalizados de los bloques JSON internos. */
export function placesFromJson(data: any[]): ExtractedPlace[] {
  const out: ExtractedPlace[] = [];
  const push = (p: any) => {
    const lat = Number(p?.lat ?? p?.latitude);
    const lng = Number(p?.lng ?? p?.lon ?? p?.longitude);
    const name = typeof p?.name === "string" ? p.name : typeof p?.title === "string" ? p.title : null;
    if (
      !name ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) return;
    const description = [p?.description, p?.descripcion]
      .find((value) => typeof value === "string" && value.trim());
    const address = [p?.address, p?.direccion]
      .find((value) => typeof value === "string" && value.trim());
    const googleMapsUrl = [p?.google_maps_url, p?.googleMapsUrl, p?.googleMapsUri, p?.url_google_maps]
      .find((value) => typeof value === "string" && value.trim());
    const googleRatingValue = Number(p?.google_rating ?? p?.googleRating ?? p?.rating);
    const phone = [p?.phone, p?.telefono, p?.internationalPhoneNumber]
      .find((value) => typeof value === "string" && value.trim());
    out.push({
      name,
      description: typeof description === "string" ? description.trim() : undefined,
      address: typeof address === "string" ? address.trim() : undefined,
      google_maps_url: typeof googleMapsUrl === "string" ? googleMapsUrl.trim() : undefined,
      google_rating: Number.isFinite(googleRatingValue) ? googleRatingValue : undefined,
      phone: typeof phone === "string" ? phone.trim() : undefined,
      lat,
      lng,
    });
  };
  for (const entry of data) {
    if (Array.isArray(entry)) entry.forEach(push);
    else if (Array.isArray(entry?.places)) entry.places.forEach(push);
    else if (Array.isArray(entry?.lugares)) entry.lugares.forEach(push);
    else if (entry && typeof entry === "object") push(entry);
  }
  return out;
}
