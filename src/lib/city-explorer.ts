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
];

/** Prompt de reserva usado si aún no existe registro en `ai_prompts`. */
export function fallbackPromptFor(q: CityQuery) {
  return `${q.title}\n\n{{input}}`;
}
