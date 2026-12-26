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

function capToLifetime(days: number, profile?: ProfileLite | null) {
  const lifetime = daysLived(profile);
  return Math.min(lifetime ?? Number.POSITIVE_INFINITY, Math.max(0, days));
}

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
    const sameResidencePlace = samePlace({ name: birth.city, country: birth.country }, current);
    const currentRaw = daysBetween(current?.date_from, current?.date_to);
    // When birth and current residence are the same place, they represent one
    // continuous period. Start at the birth date instead of adding both
    // records, which would count that period twice.
    const residenceRaw = sameResidencePlace
      ? daysBetween(birth?.date_from, current?.date_to)
      : currentRaw;
    // The current residence period must exclude days spent in every other
    // city. Days assigned to the residence city itself are not deducted.
    const daysOutsideCurrentCity = cities.reduce(
      (sum, city) => samePlace(city, current) ? sum : sum + Math.max(0, Number(city.dias ?? 0) || 0),
      0,
    );
    const currentDays = Math.max(0, residenceRaw - daysOutsideCurrentCity);
    let birthDays = daysBetween(birth?.date_from, birth?.date_to);
    // If the travel days are greater than the current residence period, use
    // the excess only once, against the birth-city period, avoiding negative
    // balances while preserving the total time lived.
    if (!sameResidencePlace && currentRaw < daysOutsideCurrentCity) {
      birthDays = Math.max(0, birthDays - (daysOutsideCurrentCity - currentRaw));
    }
    const m = new Map<string, number>();
    for (const city of cities) {
      const key = keyOf(city);
      const isBirthCity = samePlace(city, birth);
      const isCurrentCity = samePlace(city, current);
      if (sameResidencePlace && isCurrentCity) m.set(key, capToLifetime(currentDays, p));
      else if (isBirthCity && isCurrentCity) m.set(key, capToLifetime(birthDays + currentDays, p));
      else if (isBirthCity) m.set(key, capToLifetime(birthDays, p));
      else if (isCurrentCity) m.set(key, capToLifetime(currentDays, p));
      else m.set(key, capToLifetime(Number(city.dias ?? 0) || 0, p));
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
    m.set(keyOf(c), capToLifetime(d, p));
    others += d;
  }
  for (const c of cities) {
    if (res && norm(c.name) === res) m.set(keyOf(c), lived == null ? 0 : capToLifetime(lived - others, p));
  }
  return m;
}

/** Días por país. El país de residencia se calcula por diferencia con el resto. */
export function countryDaysMap(cities: CityLite[], p?: ProfileLite | null): Map<string, number> {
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
    const currentCountry = norm(current?.country);
    const birthCountry = norm(birth?.country);
    const sameResidenceCountry = currentCountry === birthCountry;
    const currentRaw = daysBetween(current?.date_from, current?.date_to);
    const residenceRaw = sameResidenceCountry
      ? daysBetween(birth?.date_from, current?.date_to)
      : currentRaw;
    const daysOutsideCurrentCountry = cities.reduce((sum, city) =>
      norm(city.country) === currentCountry ? sum : sum + Math.max(0, Number(city.dias ?? 0) || 0), 0);
    const daysTravelledWithinCurrentCountry = cities.reduce((sum, city) =>
      norm(city.country) === currentCountry ? sum + Math.max(0, Number(city.dias ?? 0) || 0) : sum, 0);
    const currentCountryDays = sameResidenceCountry
      ? Math.max(0, residenceRaw - daysOutsideCurrentCountry)
      : Math.max(0, residenceRaw - daysOutsideCurrentCountry) + daysTravelledWithinCurrentCountry;
    let birthCountryDays = daysBetween(birth?.date_from, birth?.date_to);
    if (!sameResidenceCountry && currentRaw < daysOutsideCurrentCountry) {
      birthCountryDays = Math.max(0, birthCountryDays - (daysOutsideCurrentCountry - currentRaw));
    }

    const m = new Map<string, number>();
    for (const city of cities) {
      const country = (city.country ?? "").trim();
      if (!country) continue;
      const key = norm(country);
      if (key === currentCountry || key === birthCountry) continue;
      m.set(country, capToLifetime((m.get(country) ?? 0) + Math.max(0, Number(city.dias ?? 0) || 0), p));
    }
    if (current?.country?.trim()) m.set(current.country.trim(), capToLifetime(currentCountryDays, p));
    if (birth?.country?.trim() && !sameResidenceCountry) {
      const currentBirthValue = m.get(birth.country.trim()) ?? 0;
      m.set(birth.country.trim(), capToLifetime(currentBirthValue + birthCountryDays + cities.reduce((sum, city) =>
        norm(city.country) === birthCountry ? sum + Math.max(0, Number(city.dias ?? 0) || 0) : sum, 0), p));
    }
    for (const record of records) if (record.country.trim() && !m.has(record.country.trim())) m.set(record.country.trim(), 0);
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
    m.set(country, capToLifetime((m.get(country) ?? 0) + d, p));
    others += d;
  }
  if (resCountry) {
    const label = cities.find((c) => norm(c.country) === resCountry)?.country?.trim() ?? p?.residence_country ?? "";
    if (label) m.set(label, lived == null ? 0 : capToLifetime(lived - others, p));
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

/** El paseo corresponde solo a Andando; la bicicleta forma parte del resto de medios. */
export function movementTotals(transports: ReadonlyArray<{ key: string; km: number }>) {
  let walkingKm = 0;
  let walkingHours = 0;
  let travellingKm = 0;
  let travellingHours = 0;
  for (const transport of transports) {
    const hours = hoursFor(transport.key, transport.km);
    if (transport.key === "andando") {
      walkingKm += transport.km;
      walkingHours += hours;
    } else {
      travellingKm += transport.km;
      travellingHours += hours;
    }
  }
  return {
    walkingKm,
    travellingKm,
    walking: walkingHours / 24,
    travelling: travellingHours / 24,
  };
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
