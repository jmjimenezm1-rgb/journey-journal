export type CountryFigureSettings = Record<string, string[]>;

export const DEFAULT_COUNTRY_FIGURES: Record<string, string> = {
  espana: "💃",
  mexico: "🌮🍾",
  italia: "🚣",
  japon: "👘",
  india: "🧕",
  francia: "🗼",
  brasil: "🏖️",
  peru: "🏔️",
  cuba: "🏝️",
  filipinas: "🌴",
  panama: "⛵",
  grecia: "🏛️",
  austria: "🎻",
  chile: "⛰️",
  colombia: "☕",
  estadosunidos: "🗽🦅",
  portugal: "🏄",
  argentina: "⚽🥩",
  nicaragua: "🌋",
  uruguay: "🧉",
  reinounido: "👑",
  tailandia: "🛕🐘",
  republicacheca: "🍺",
  polonia: "🥟",
  alemania: "🍺🥨",
  egipto: "🐫",
  republicadominicana: "🌴🥥",
};

export const COUNTRY_FIGURE_OPTIONS = Array.from(new Set([
  "💃", "🌮", "🍾", "🚣", "👘", "🧕", "🗼", "🏖️", "🏔️", "🏝️", "🌴", "⛵", "🏛️", "🎻",
  "⛰️", "☕", "🗽", "🦅", "🏄", "⚽", "🥩", "🌋", "🧉", "👑", "🛕", "🐘", "🍺", "🥟", "🥨", "🐫", "🥥", "🍃", "🌍", "☀️",
]));

const DEFAULT_COUNTRY_FIGURE_VALUES: Record<string, string[]> = {
  mexico: ["🌮", "🍾"],
  estadosunidos: ["🗽", "🦅"],
  argentina: ["⚽", "🥩"],
  tailandia: ["🛕", "🐘"],
  alemania: ["🍺", "🥨"],
  republicadominicana: ["🌴", "🥥"],
};

export function normalizeCountryKey(value?: string | null) {
  return (value ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
}

export function countryFigure(country: string, settings?: CountryFigureSettings | null) {
  const key = normalizeCountryKey(country);
  if (settings && Object.prototype.hasOwnProperty.call(settings, key)) {
    return (settings[key] ?? []).filter(Boolean).slice(0, 2).join("");
  }
  return DEFAULT_COUNTRY_FIGURES[key] ?? "";
}

export function countryFigureValues(country: string, settings?: CountryFigureSettings | null) {
  const key = normalizeCountryKey(country);
  if (settings && Object.prototype.hasOwnProperty.call(settings, key)) {
    return (settings[key] ?? []).filter(Boolean).slice(0, 2);
  }
  return DEFAULT_COUNTRY_FIGURE_VALUES[key] ?? (DEFAULT_COUNTRY_FIGURES[key] ? [DEFAULT_COUNTRY_FIGURES[key]] : []);
}
