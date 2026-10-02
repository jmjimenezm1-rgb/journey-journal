/** Utilidades de cálculo de tiempo vivido, días por ciudad/país y conversión km→horas. */

export interface ProfileLite {
  birth_date?: string | null;
  birth_city?: string | null;
  residence_city?: string | null;
  residence_country?: string | null;
  residence_records?: ResidenceRecord[] | null;
}

export interface ResidenceRecord {
  city: string;
  country: string;
  date_from: string;
  date_to?: string | null;
}

export interface CityLite {
  id?: string | null;
  name: string;
  country?: string | null;
  dias?: number | null;
}

export const norm = (s?: string | null) => (s ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Días transcurridos desde la fecha de nacimiento hasta hoy. */
export function daysLived(p?: ProfileLite | null): number | null {
  if (!p?.birth_date) return null;
  const b = new Date(p.birth_date).getTime();
  if (Number.isNaN(b)) return null;
  return Math.max(0, Math.floor((Date.now() - b) / 86400000));
}

const keyOf = (c: CityLite) => c.id ?? norm(c.name);

/** Días por ciudad. La ciudad de residencia se calcula por diferencia con el resto. */
export function cityDaysMap(cities: CityLite[], p?: ProfileLite | null): Map<string, number> {
  const records = (p?.residence_records ?? []).filter((record) => record?.city?.trim() && record?.country?.trim() && record?.date_from);
  if (records.length) {
    const birth = records[0];
    const current = [...records].reverse().find((record) => !record.date_to) ?? records[records.length - 1];
    const dateOnly = (value?: string | null) => value ? new Date(`${value.slice(0, 10)}T00:00:00`) : null;
    const daysBetween = (from?: string | null, to?: string | null) => {
      const start = dateOnly(from);
      if (!start || Number.isNaN(start.getTime())) return 0;
      const end = dateOnly(to) ?? new Date();
      return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86400000) + 1);
    };
    const samePlace = (city: CityLite, record: ResidenceRecord) => norm(city.name) === norm(record.city) && norm(city.country) === norm(record.country);
    const travelDays = cities.reduce((sum, city) => sum + Math.max(0, Number(city.dias ?? 0) || 0), 0);
    const currentRaw = daysBetween(current?.date_from);
    const currentDays = Math.max(0, currentRaw - travelDays);
    let birthDays = daysBetween(birth?.date_from, birth?.date_to);
    if (currentRaw < travelDays) birthDays = Math.max(0, birthDays - (travelDays - currentRaw));
    const m = new Map<string, number>();
    for (const city of cities) {
      const key = keyOf(city);
      if (samePlace(city, birth)) m.set(key, birthDays);
      else if (samePlace(city, current)) m.set(key, currentDays);
      else m.set(key, Math.max(0, Number(city.dias ?? 0) || 0));
    }
    return m;
  }

  // Compatibilidad con perfiles antiguos sin residence_records.
  const lived = daysLived(p);
  const res = norm(p?.residence_city);
  const m = new Map<string, number>();
  let others = 0;
  for (const c of cities) {
    if (res && norm(c.name) === res) continue;
    const d = Number(c.dias ?? 0) || 0;
    m.set(keyOf(c), d);
    others += d;
  }
  for (const c of cities) {
    if (res && norm(c.name) === res) m.set(keyOf(c), lived == null ? 0 : Math.max(0, lived - others));
  }
  return m;
}

/** Días por país. El país de residencia se calcula por diferencia con el resto. */
export function countryDaysMap(cities: CityLite[], p?: ProfileLite | null): Map<string, number> {
  const records = (p?.residence_records ?? []).filter((record) => record?.city?.trim() && record?.country?.trim() && record?.date_from);
  if (records.length) {
    const cityDays = cityDaysMap(cities, p);
    const m = new Map<string, number>();
    for (const city of cities) {
      const country = (city.country ?? "").trim();
      if (!country) continue;
      m.set(country, (m.get(country) ?? 0) + (cityDays.get(keyOf(city)) ?? 0));
    }
    for (const record of records) if (!m.has(record.country.trim())) m.set(record.country.trim(), 0);
    return m;
  }

  const lived = daysLived(p);
  let resCountry = norm(p?.residence_country);
  if (!resCountry && p?.residence_city) {
    const c = cities.find((x) => norm(x.name) === norm(p.residence_city));
    resCountry = norm(c?.country);
  }
  const m = new Map<string, number>();
  let others = 0;
  for (const c of cities) {
    const country = (c.country ?? "").trim();
    if (!country) continue;
    if (norm(country) === resCountry) {
      if (!m.has(country)) m.set(country, 0);
      continue;
    }
    const d = Number(c.dias ?? 0) || 0;
    m.set(country, (m.get(country) ?? 0) + d);
    others += d;
  }
  if (resCountry) {
    const label = cities.find((c) => norm(c.country) === resCountry)?.country?.trim() ?? p?.residence_country ?? "";
    if (label) m.set(label, lived == null ? 0 : Math.max(0, lived - others));
  }
  return m;
}

export function pct(days: number, lived: number | null): string {
  if (!lived) return "—";
  return `${((days / lived) * 100).toFixed(1)}%`;
}

export function yearsAndDays(days: number) {
  const years = days / 365.25;
  return { years: years >= 1 ? years.toFixed(1) : years.toFixed(2), days };
}

/** Rango de años: si hay más de dos, muestra el más antiguo y el más reciente separados por guion. */
export function yearsRange(years: Iterable<string>): string {
  const list = [...new Set([...years].filter(Boolean))].sort();
  if (list.length === 0) return "";
  if (list.length <= 2) return list.join(", ");
  return `${list[0]}-${list[list.length - 1]}`;
}

/** km por hora para cada medio de transporte. */
export const KM_PER_HOUR: Record<string, number> = {
  avion: 800,
  tren: 200,
  autobus: 100,
  coche: 100,
  metro: 10,
  barco: 40,
  andando: 5,
  bicicleta: 25,
};

export const TRANSPORT_LABEL: Record<string, string> = {
  avion: "Avión",
  tren: "Tren",
  autobus: "Autobús",
  coche: "Coche",
  metro: "Metro",
  barco: "Barco",
  andando: "Andando",
  bicicleta: "Bicicleta",
};

export const TRANSPORT_ICON: Record<string, string> = {
  avion: "✈️", tren: "🚆", autobus: "🚌", coche: "🚗", metro: "🚇", barco: "🛳️", andando: "🚶", bicicleta: "🚲",
};

export function hoursFor(kind: string, km: number): number {
  const r = KM_PER_HOUR[kind] ?? 100;
  return km / r;
}

/** Mapea el tipo de transporte de un viaje a la clave de kilómetros del perfil. */
export const TRANSPORT_TO_PROFILE: Record<string, string> = {
  train: "tren",
  bus: "autobus",
  own_car: "coche",
  rental_car: "coche",
  taxi: "coche",
  shared: "coche",
  metro: "metro",
  ferry: "barco",
  flight: "avion",
  other: "andando",
};

/** Distancia en km entre dos coordenadas (haversine). */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
