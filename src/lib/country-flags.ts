/**
 * Bandera de un país por su nombre en español, como en la «vista mapa» de
 * Países. Lo usa la portada nueva (mapamundi y filtros de país) sin tocar
 * aquella pantalla.
 */
const normCountry = (value?: string | null) =>
  (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const COUNTRY_CODES: Record<string, string> = {
  alemania: "de",
  argentina: "ar",
  australia: "au",
  austria: "at",
  belgica: "be",
  brasil: "br",
  canada: "ca",
  chile: "cl",
  china: "cn",
  colombia: "co",
  croacia: "hr",
  cuba: "cu",
  dinamarca: "dk",
  egipto: "eg",
  espana: "es",
  estadosunidos: "us",
  francia: "fr",
  grecia: "gr",
  hungria: "hu",
  india: "in",
  irlanda: "ie",
  islandia: "is",
  italia: "it",
  japon: "jp",
  mexico: "mx",
  noruega: "no",
  paisesbajos: "nl",
  peru: "pe",
  polonia: "pl",
  portugal: "pt",
  reinounido: "gb",
  inglaterra: "gb",
  holanda: "nl",
  corea: "kr",
  republicacheca: "cz",
  rumania: "ro",
  rusia: "ru",
  suecia: "se",
  suiza: "ch",
  tailandia: "th",
  turquia: "tr",
  ucrania: "ua",
  uruguay: "uy",
  vietnam: "vn",
  coreadelsur: "kr",
  sudafrica: "za",
  nuevazelanda: "nz",
  filipinas: "ph",
  indonesia: "id",
  malasia: "my",
  singapur: "sg",
  israel: "il",
  jordania: "jo",
  marruecos: "ma",
  emiratosarabesunidos: "ae",
  costarica: "cr",
  guatemala: "gt",
  nicaragua: "ni",
  panama: "pa",
  republicadominicana: "do",
};

export function countryFlagUrl(country: string) {
  const code = countryCode(country);
  return code ? `https://flagcdn.com/w160/${code}.png` : null;
}

function countryCode(country: string) {
  return COUNTRY_CODES[normCountry(country).replace(/\s+/g, "")] ?? "";
}
