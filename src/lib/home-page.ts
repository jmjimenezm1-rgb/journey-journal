import { supabase } from "@/integrations/supabase/client";
import { cityDaysMap, movementTotals, norm } from "@/lib/profile-stats";
import { normalizePlaceCategory } from "@/lib/place-categories";

/**
 * Parámetros de la portada pública, configurados en Admin (privado) y
 * guardados en la fila única de `home_media_settings`.
 *
 * Valores por defecto seguros: si la base de datos no responde o la
 * migración aún no se ha aplicado, se muestra la portada nueva con la
 * foto guardada en el código, fondo beis claro y datos de todos los
 * viajeros.
 */
export type HomeVersion = "original" | "new";
export type HomeBackground = "beige" | "dark-brown";
export type HomeHeroSource = "saved" | "gallery";

export interface HomePageSettings {
  version: HomeVersion;
  heroSource: HomeHeroSource;
  heroPhotoId: string | null;
  background: HomeBackground;
  allTravelers: boolean;
  travelerUserId: string | null;
  /** Ciudades destacadas elegidas en Admin, en orden (máx. 4). */
  featuredCityIds: string[];
}

export const DEFAULT_HOME_SETTINGS: HomePageSettings = {
  version: "new",
  heroSource: "saved",
  heroPhotoId: null,
  background: "beige",
  allTravelers: true,
  travelerUserId: null,
  featuredCityIds: [],
};

/** Nombre de usuario del administrador, viajero por defecto en Admin. */
export const DEFAULT_TRAVELER_USERNAME = "jmjimenezm1";

const SETTINGS_COLUMNS =
  "home_version,home_hero_source,home_hero_photo_id,home_background,home_all_travelers,home_traveler_user_id,home_featured_city_ids";
// Columnas anteriores a las ciudades destacadas: si el script actualizado
// aún no se ha lanzado, se leen estas y la portada usa el criterio de
// favoritas con más lugares imprescindibles.
const LEGACY_SETTINGS_COLUMNS =
  "home_version,home_hero_source,home_hero_photo_id,home_background,home_all_travelers,home_traveler_user_id";

export async function fetchHomePageSettings(): Promise<HomePageSettings> {
  try {
    let { data, error } = await (supabase.from("home_media_settings") as any)
      .select(SETTINGS_COLUMNS)
      .eq("id", true)
      .maybeSingle();
    if (error) {
      ({ data, error } = await (supabase.from("home_media_settings") as any)
        .select(LEGACY_SETTINGS_COLUMNS)
        .eq("id", true)
        .maybeSingle());
    }
    if (error || !data) return DEFAULT_HOME_SETTINGS;
    return {
      version: data.home_version === "original" ? "original" : "new",
      heroSource: data.home_hero_source === "gallery" ? "gallery" : "saved",
      heroPhotoId: data.home_hero_photo_id ?? null,
      background: data.home_background === "dark-brown" ? "dark-brown" : "beige",
      allTravelers: data.home_all_travelers !== false,
      travelerUserId: data.home_traveler_user_id ?? null,
      featuredCityIds: Array.isArray(data.home_featured_city_ids)
        ? data.home_featured_city_ids.filter((id: unknown) => typeof id === "string").slice(0, 4)
        : [],
    };
  } catch {
    return DEFAULT_HOME_SETTINGS;
  }
}

export async function saveHomePageSettings(
  update: Partial<{
    home_version: HomeVersion;
    home_hero_source: HomeHeroSource;
    home_hero_photo_id: string | null;
    home_background: HomeBackground;
    home_all_travelers: boolean;
    home_traveler_user_id: string | null;
    home_featured_city_ids: string[];
  }>,
): Promise<{ error: string | null }> {
  const { error } = await (supabase.from("home_media_settings") as any)
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq("id", true);
  return { error: error?.message ?? null };
}

export interface TravelerOption {
  id: string;
  displayName: string;
  isAdmin: boolean;
}

/**
 * Viajeros elegibles en Admin. El administrador (jmjimenezm1) se identifica
 * por su rol `admin` en `user_roles`; su correo no está en `profiles`, así
 * que no se puede resolver por nombre de usuario desde la parte pública.
 */
export async function fetchTravelerOptions(): Promise<TravelerOption[]> {
  const [profiles, roles] = await Promise.all([
    supabase.from("profiles").select("id,display_name").order("display_name"),
    supabase.from("user_roles").select("user_id,role").eq("role", "admin"),
  ]);
  const adminIds = new Set((roles.data ?? []).map((r: any) => r.user_id));
  return (profiles.data ?? [])
    .map((p: any) => ({
      id: p.id,
      displayName: p.display_name?.trim() || "Viajero",
      isAdmin: adminIds.has(p.id),
    }))
    .sort(
      (a, b) =>
        Number(b.isAdmin) - Number(a.isAdmin) || a.displayName.localeCompare(b.displayName, "es"),
    );
}

/**
 * Resuelve el viajero cuyos datos públicos muestra la portada.
 * `null` = todos los viajeros. Si Admin desmarca «todos» sin elegir viajero,
 * se usa el administrador (jmjimenezm1) por defecto.
 */
export async function resolveHomeTravelerId(settings: HomePageSettings): Promise<string | null> {
  if (settings.allTravelers) return null;
  if (settings.travelerUserId) return settings.travelerUserId;
  try {
    const { data } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin")
      .limit(1)
      .maybeSingle();
    return data?.user_id ?? null;
  } catch {
    return null;
  }
}

/**
 * Viajero cuyos datos públicos deben mostrar las vistas públicas coherentes
 * con la portada (Profile público y Pasaporte público): el seleccionado en
 * Admin, o `null` para todos los viajeros (también si el script de
 * parámetros aún no se ha lanzado).
 */
export async function fetchPublicTravelerId(): Promise<string | null> {
  return resolveHomeTravelerId(await fetchHomePageSettings());
}

const PAGE_SIZE = 1000;

async function fetchAllPublicRows(
  table: string,
  select: string,
  userId: string | null,
  orderBy?: string,
) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = (supabase.from(table as any) as any)
      .select(select)
      .eq("visibility", "public")
      .range(offset, offset + PAGE_SIZE - 1);
    if (userId) query = query.eq("user_id", userId);
    if (orderBy) query = query.order(orderBy, { ascending: true });
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

export interface HomeFavoriteLists {
  trips: any[];
  cities: any[];
  places: any[];
  restaurants: any[];
  hotels: any[];
}

/** Fila de país para el mapamundi incrustado de la portada. */
export interface HomeCountryRow {
  country: string;
  cities: number;
  trips: number;
  visits: number;
  days: number;
  livedYears: number;
  lat: number | null;
  lng: number | null;
  status: "visited" | "planned" | "ongoing";
}

export interface HomePageData {
  counters: { countries: number; trips: number; cities: number; places: number };
  totals: { photos: number; kmAvion: number; cityDays: number };
  /**
   * Estadísticas de Profile en modo público (mismo cálculo que
   * `explore.profile.tsx` + `ProfileDashboard`): vueltas al mundo sobre
   * 40.000 km, días visitando sin la ciudad de residencia y días a bordo
   * según km por transporte. Respeta el parámetro todos/un viajero.
   */
  profileStats: {
    worldRounds: number;
    totalKm: number;
    walkingWorldRounds: number;
    walkingKm: number;
    visitingDays: number;
    travellingDays: number;
    travellingKm: number;
  };
  favorites: HomeFavoriteLists;
  /**
   * Países más visitados, mismo criterio que Profile («Países más
   * visitados»): por cada viaje público se suma `veces_visitado`
   * (o 1 si no consta) a cada país del viaje. Respeta el parámetro
   * todos/un viajero porque los viajes ya vienen filtrados.
   */
  mostVisitedCountries: Array<{ country: string; times: number }>;
  /** Ciudades favoritas/destacadas con foto para tarjetas. */
  featuredCities: any[];
  /** Países para el mapamundi de la portada, con datos de visitas. */
  countries: HomeCountryRow[];
  searchIndex: {
    trips: any[];
    cities: any[];
    places: any[];
    restaurants: any[];
    hotels: any[];
    photoSiteIds: Set<string>;
    cityNameById: Map<string, string>;
    cityCountryById: Map<string, string>;
  };
  /** Ciudades con más lugares imprescindibles, para «Si solo tienes un día». */
  oneDayOptions: Array<{ city: any; places: any[]; restaurants: any[]; hotels: any[] }>;
  /**
   * Todas las ciudades con lugares imprescindibles, restaurantes u hoteles,
   * para el buscador de un día (modos monumento/restaurantes/hotel).
   */
  oneDayAll: Array<{ city: any; places: any[]; restaurants: any[]; hotels: any[] }>;
  collections: Array<{
    name: string;
    count: number;
    /** Lugares de ejemplo, clicables hacia su pantalla de lugar. */
    samples: Array<{ id: string; name: string; cityId?: string | null }>;
  }>;
  rankings: Array<{
    title: string;
    items: Array<{
      label: string;
      detail: string;
      /** País del elemento, para mostrar su bandera a la derecha. */
      country?: string | null;
      target: { to: string; params?: Record<string, string>; search?: Record<string, unknown> };
    }>;
  }>;
  onThisDay: any[];
  /** Viaje cuya fecha de inicio está más cerca de hoy (mes/día), si no hay de hoy. */
  nearestTrip: any | null;
  /** Tablas que fallaron; el resto de datos sigue disponible. */
  failures: string[];
}

const isEssential = (row: any) => row.relevance === "imprescindible";
const isEssentialFiveStars = (row: any) => isEssential(row) && Number(row.rating ?? 0) === 5;

/**
 * Una única fuente para contadores, favoritos y buscador de la portada,
 * con el mismo criterio que Profile en modo público: favoritos =
 * imprescindibles y, en lugares/restaurantes/hoteles, nota 5.
 *
 * Columnas verificadas contra `src/integrations/supabase/types.ts` y
 * `explore.profile.tsx`: restaurantes y hoteles NO tienen `cover_url`
 * (pedirla hacía fallar toda la carga y la portada quedaba sin datos).
 * Cada tabla se pide de forma independiente: si una falla, las demás
 * secciones siguen mostrando sus datos.
 */
const PROFILE_KM_FIELDS = [
  "km_tren",
  "km_autobus",
  "km_coche",
  "km_metro",
  "km_barco",
  "km_andando",
  "km_bicicleta",
] as const;

/** Perfiles para las cifras de Profile, como en `explore.profile.tsx`. */
async function fetchProfilesForStats(userId: string | null) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = (supabase.from("profiles") as any)
      .select(
        [
          "id",
          "birth_date",
          "birth_city",
          "residence_city",
          "residence_country",
          "residence_records",
          ...PROFILE_KM_FIELDS,
        ].join(","),
      )
      .range(offset, offset + PAGE_SIZE - 1);
    if (userId) query = query.eq("id", userId);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

export async function fetchHomePageData(
  userId: string | null,
  featuredCityIds: string[] = [],
): Promise<HomePageData> {
  const specs: Array<[string, Promise<any[]>]> = [
    ["ciudades", fetchAllPublicRows("cities", "id,user_id,name,country,description,dias,relevance,cover_url,lat,lng", userId)],
    ["viajes", fetchAllPublicRows("trips", "id,user_id,name,description,countries,relevance,cover_url,start_date,end_date,numero_dias,km_avion,veces_visitado,status", userId)],
    ["lugares", fetchAllPublicRows("places", "id,user_id,name,description,city_id,relevance,rating,visited,google_rating,cover_url,categoria,category,created_at", userId, "created_at")],
    ["restaurantes", fetchAllPublicRows("restaurants", "id,user_id,name,description,city_id,relevance,rating,google_rating,cuisine", userId)],
    ["hoteles", fetchAllPublicRows("hotels", "id,user_id,name,city_id,relevance,rating,google_rating,zona_recomendada", userId)],
    ["fotos", fetchAllPublicRows("photos", "id,site_id,city_id,trip_id,storage_path,is_cover,is_favorite,created_at", userId)],
    ["perfiles", fetchProfilesForStats(userId)],
  ];
  const settled = await Promise.allSettled(specs.map(([, promise]) => promise));
  const failures: string[] = [];
  const rows = settled.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    failures.push(specs[index][0]);
    return [] as any[];
  });
  const [cities, trips, places, restaurants, hotels, photos, profiles] = rows;

  const cityNameById = new Map(cities.map((c: any) => [c.id, c.name]));
  const cityCountryById = new Map(
    cities.filter((c: any) => c.country).map((c: any) => [c.id, c.country]),
  );
  const photoSiteIds = new Set(photos.map((p: any) => p.site_id).filter(Boolean) as string[]);
  const photoByCity = new Map<string, string>();
  const photoByTrip = new Map<string, string>();
  for (const photo of [...photos].sort(
    (a: any, b: any) =>
      Number(b.is_cover ?? false) - Number(a.is_cover ?? false) ||
      Number(b.is_favorite ?? false) - Number(a.is_favorite ?? false),
  )) {
    if (photo.city_id && photo.storage_path && !photoByCity.has(photo.city_id))
      photoByCity.set(photo.city_id, photo.storage_path);
    if (photo.trip_id && photo.storage_path && !photoByTrip.has(photo.trip_id))
      photoByTrip.set(photo.trip_id, photo.storage_path);
  }
  const withImage = (row: any, byId: Map<string, string>) => ({
    ...row,
    imagePath: byId.get(row.id) ?? null,
  });

  const counters = {
    countries: new Set([
      ...cities.map((c: any) => c.country).filter(Boolean),
      ...trips.flatMap((t: any) => (Array.isArray(t.countries) ? t.countries : [])),
    ]).size,
    trips: trips.length,
    cities: cities.length,
    places: places.filter(isEssentialFiveStars).length,
  };
  const totals = {
    photos: photos.length,
    kmAvion: trips.reduce((sum: number, t: any) => sum + (Number(t.km_avion) || 0), 0),
    cityDays: cities.reduce((sum: number, c: any) => sum + (Number(c.dias) || 0), 0),
  };

  const byCountryName = (a: any, b: any) =>
    String(a.country ?? a.countries?.[0] ?? "").localeCompare(
      String(b.country ?? b.countries?.[0] ?? ""),
      "es",
    ) || String(a.name ?? "").localeCompare(String(b.name ?? ""), "es");

  const favorites: HomeFavoriteLists = {
    trips: trips.filter(isEssential).sort(byCountryName).slice(0, 10).map((t: any) => withImage(t, photoByTrip)),
    cities: cities.filter(isEssential).sort(byCountryName).slice(0, 10).map((c: any) => withImage(c, photoByCity)),
    places: places.filter(isEssentialFiveStars).slice(0, 10),
    restaurants: restaurants.filter(isEssentialFiveStars).slice(0, 5),
    hotels: hotels.filter(isEssentialFiveStars).slice(0, 5),
  };

  const visitsByCountry = new Map<string, number>();
  for (const trip of trips) {
    for (const country of Array.isArray(trip.countries) ? trip.countries : []) {
      if (!country) continue;
      visitsByCountry.set(
        country,
        (visitsByCountry.get(country) ?? 0) + (Number(trip.veces_visitado ?? 0) || 1),
      );
    }
  }
  const mostVisitedCountries = [...visitsByCountry.entries()]
    .map(([country, times]) => ({ country, times }))
    .sort((a, b) => b.times - a.times || a.country.localeCompare(b.country, "es"))
    .slice(0, 5);

  // Ciudades destacadas: las elegidas en Admin, en su orden. Si no hay
  // selección (o hay menos de cuatro, o alguna no es pública en el ámbito
  // todos/un viajero), se completa sin duplicar con el criterio anterior:
  // de las favoritas (imprescindibles), las de más lugares imprescindibles
  // públicos; desempate por foto de portada y país/nombre.
  const essentialPlacesByCity = new Map<string, number>();
  for (const place of places.filter(isEssential)) {
    if (!place.city_id) continue;
    essentialPlacesByCity.set(place.city_id, (essentialPlacesByCity.get(place.city_id) ?? 0) + 1);
  }
  const fallbackFeaturedCities = cities
    .filter(isEssential)
    .map((c: any) => withImage(c, photoByCity))
    .sort(
      (a: any, b: any) =>
        (essentialPlacesByCity.get(b.id) ?? 0) - (essentialPlacesByCity.get(a.id) ?? 0) ||
        Number(Boolean(b.cover_url || b.imagePath)) - Number(Boolean(a.cover_url || a.imagePath)) ||
        byCountryName(a, b),
    );
  const cityById = new Map(cities.map((c: any) => [c.id, withImage(c, photoByCity)]));
  const featuredCities: any[] = [];
  for (const id of featuredCityIds) {
    const city = cityById.get(id);
    if (city && !featuredCities.some((c) => c.id === id)) featuredCities.push(city);
    if (featuredCities.length >= 4) break;
  }
  for (const city of fallbackFeaturedCities) {
    if (featuredCities.length >= 4) break;
    if (!featuredCities.some((c) => c.id === city.id)) featuredCities.push(city);
  }

  // Países del mapamundi: mismo criterio público que la «vista mapa» de
  // Países (visitas, estado y centro medio de sus ciudades), sobre los
  // datos ya filtrados por el parámetro todos/un viajero.
  const countryMap = new Map<
    string,
    {
      cities: number;
      trips: number;
      visits: number;
      days: number;
      pts: Array<{ lat: number; lng: number }>;
      visited: boolean;
      planned: boolean;
      ongoing: boolean;
    }
  >();
  const countryEntry = (country: string) => {
    const key = country.trim();
    if (!countryMap.has(key))
      countryMap.set(key, {
        cities: 0,
        trips: 0,
        visits: 0,
        days: 0,
        pts: [],
        visited: false,
        planned: false,
        ongoing: false,
      });
    return countryMap.get(key)!;
  };
  for (const trip of trips) {
    for (const country of Array.isArray(trip.countries) ? trip.countries : []) {
      if (!country) continue;
      const entry = countryEntry(country);
      const times = Number(trip.veces_visitado ?? 0) || 0;
      entry.trips += 1;
      entry.visits += Math.max(0, times || (trip.status === "finished" ? 1 : 0));
      entry.visited ||= times > 0 || trip.status === "finished";
      entry.planned ||= trip.status === "planned";
      entry.ongoing ||= trip.status === "ongoing";
    }
  }
  for (const city of cities) {
    if (!city.country) continue;
    const entry = countryEntry(city.country);
    entry.cities += 1;
    entry.days += Math.max(0, Number(city.dias ?? 0) || 0);
    if (city.lat != null && city.lng != null)
      entry.pts.push({ lat: Number(city.lat), lng: Number(city.lng) });
  }
  const countries: HomeCountryRow[] = [...countryMap.entries()]
    .map(([country, entry]) => ({
      country,
      cities: entry.cities,
      trips: entry.trips,
      visits: entry.visits,
      days: entry.days,
      livedYears: entry.days / 365.25,
      lat: entry.pts.length
        ? entry.pts.reduce((sum, point) => sum + point.lat, 0) / entry.pts.length
        : null,
      lng: entry.pts.length
        ? entry.pts.reduce((sum, point) => sum + point.lng, 0) / entry.pts.length
        : null,
      status: (entry.ongoing
        ? "ongoing"
        : entry.visited
          ? "visited"
          : "planned") as HomeCountryRow["status"],
    }))
    .sort((a, b) => b.cities - a.cities || a.country.localeCompare(b.country, "es"));

  const essentialByCity = new Map<string, any[]>();
  for (const place of places.filter(isEssentialFiveStars)) {
    if (!place.city_id) continue;
    const list = essentialByCity.get(place.city_id) ?? [];
    list.push(place);
    essentialByCity.set(place.city_id, list);
  }
  // Restaurantes y hoteles por ciudad para los modos de «Si solo tienes
  // un día»: primero los imprescindibles de 5 estrellas, después por
  // relevancia y nota. Ya vienen filtrados por visibilidad pública y
  // por el parámetro todos/un viajero.
  const relevanceOrder: Record<string, number> = {
    imprescindible: 0,
    muy_interesante: 1,
    interesante: 2,
    recomendable: 3,
  };
  const groupByCity = (rows: any[]) => {
    const byCity = new Map<string, any[]>();
    for (const row of rows) {
      if (!row.city_id) continue;
      const list = byCity.get(row.city_id) ?? [];
      list.push(row);
      byCity.set(row.city_id, list);
    }
    for (const list of byCity.values()) {
      list.sort(
        (a: any, b: any) =>
          Number(isEssentialFiveStars(b)) - Number(isEssentialFiveStars(a)) ||
          (relevanceOrder[a.relevance] ?? 4) - (relevanceOrder[b.relevance] ?? 4) ||
          Number(b.rating ?? 0) - Number(a.rating ?? 0) ||
          Number(b.google_rating ?? 0) - Number(a.google_rating ?? 0) ||
          String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
      );
    }
    return byCity;
  };
  const restaurantsByCity = groupByCity(restaurants);
  const hotelsByCity = groupByCity(hotels);
  const oneDayEntry = (cityId: string, placeLimit: number) => ({
    city: cities.find((c: any) => c.id === cityId),
    places: [...(essentialByCity.get(cityId) ?? [])]
      .sort(
        (a: any, b: any) =>
          Number(b.google_rating ?? 0) - Number(a.google_rating ?? 0) ||
          String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
      )
      .slice(0, placeLimit),
    restaurants: restaurantsByCity.get(cityId) ?? [],
    hotels: (hotelsByCity.get(cityId) ?? []).slice(0, 8),
  });

  const oneDayOptions = [...essentialByCity.keys()]
    .map((cityId) => oneDayEntry(cityId, 6))
    .filter((option) => option.city)
    .sort((a, b) => b.places.length - a.places.length)
    .slice(0, 6)
    .map((option) => ({ ...option, city: withImage(option.city, photoByCity) }));

  const oneDayCityIds = new Set<string>([
    ...essentialByCity.keys(),
    ...restaurantsByCity.keys(),
    ...hotelsByCity.keys(),
  ]);
  const oneDayAll = [...oneDayCityIds]
    .map((cityId) => oneDayEntry(cityId, 8))
    .filter((option) => option.city)
    .sort((a, b) => String(a.city.name ?? "").localeCompare(String(b.city.name ?? ""), "es"))
    .map((option) => ({ ...option, city: withImage(option.city, photoByCity) }));

  // Cifras de Profile (modo público): mismo cálculo que explore.profile.tsx.
  let visitingDays = 0;
  // Ciudades visitadas: las incluidas en viajes en curso o finalizados,
  // mismo criterio que `useVisitedCities`. Si la consulta falla quedan
  // null y los rankings de ciudades visitadas usan el total de ciudades
  // por país y quedan sin viajes con escalas.
  let visitedCityIds: Set<string> | null = null;
  let visitedCitiesByTrip: Map<string, Set<string>> | null = null;
  try {
    const publicTripIds = new Set(trips.map((t: any) => t.id));
    const tripStatusById = new Map(trips.map((t: any) => [t.id, t.status]));
    const tripCityIds = new Set<string>();
    visitedCityIds = new Set<string>();
    visitedCitiesByTrip = new Map<string, Set<string>>();
    if (publicTripIds.size) {
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("trip_cities")
          .select("city_id,trip_id")
          .in("trip_id", [...publicTripIds])
          .range(offset, offset + PAGE_SIZE - 1);
        if (error) throw error;
        for (const link of data ?? []) {
          tripCityIds.add(link.city_id);
          const status = tripStatusById.get(link.trip_id);
          if (status === "finished" || status === "ongoing") {
            visitedCityIds.add(link.city_id);
            const tripCities = visitedCitiesByTrip.get(link.trip_id) ?? new Set<string>();
            tripCities.add(link.city_id);
            visitedCitiesByTrip.set(link.trip_id, tripCities);
          }
        }
        if (!data || data.length < PAGE_SIZE) break;
      }
    }
    const citiesInTrips = cities.filter((c: any) => tripCityIds.has(c.id));
    visitingDays = profiles.reduce((sum: number, profile: any) => {
      const userCities = citiesInTrips.filter((c: any) => c.user_id === profile.id);
      if (!userCities.length) return sum;
      const daysByCity = cityDaysMap(userCities, profile);
      const total = userCities.reduce(
        (acc: number, c: any) => acc + (daysByCity.get(c.id) ?? 0),
        0,
      );
      const residenceCity = profile.residence_city || profile.birth_city;
      const residenceCountry = profile.residence_country;
      const residence = userCities.reduce((acc: number, c: any) => {
        const sameCity = residenceCity && norm(c.name) === norm(residenceCity);
        const sameCountry = !residenceCountry || norm(c.country) === norm(residenceCountry);
        return sameCity && sameCountry ? acc + (daysByCity.get(c.id) ?? 0) : acc;
      }, 0);
      return sum + Math.max(0, total - residence);
    }, 0);
  } catch {
    visitedCityIds = null;
    visitedCitiesByTrip = null;
    failures.push("días visitando");
  }
  const transports = [
    { key: "avion", km: totals.kmAvion },
    ...PROFILE_KM_FIELDS.map((field) => ({
      key: field.replace(/^km_/, ""),
      km: profiles.reduce(
        (sum: number, profile: any) => sum + Math.max(0, Number(profile[field] ?? 0) || 0),
        0,
      ),
    })),
  ].filter((t) => t.km > 0);
  const movement = movementTotals(transports);
  const totalKm = transports.reduce((sum, t) => sum + t.km, 0);
  const profileStats = {
    worldRounds: totalKm / 40000,
    totalKm,
    walkingWorldRounds: movement.walkingKm / 40000,
    walkingKm: movement.walkingKm,
    visitingDays,
    travellingDays: movement.travelling,
    travellingKm: movement.travellingKm,
  };

  // Colecciones: el conteo es el total de lugares de la categoría, pero
  // los ejemplos son solo lugares visitados, en cascada por relevancia:
  // imprescindibles, muy interesantes, interesantes y el resto
  // (recomendable/otros o sin relevancia reconocida). Si un nivel no
  // completa los tres ejemplos, se rellena con el siguiente, en orden.
  const collectionRelevanceOrder: Record<string, number> = {
    imprescindible: 0,
    muy_interesante: 1,
    interesante: 2,
  };
  const collectionMap = new Map<string, { count: number; candidates: any[] }>();
  for (const place of places) {
    const name = normalizePlaceCategory(place.categoria) ?? normalizePlaceCategory(place.category) ?? "";
    if (!name) continue;
    const entry = collectionMap.get(name) ?? { count: 0, candidates: [] };
    entry.count += 1;
    if (place.visited && place.name && place.id) entry.candidates.push(place);
    collectionMap.set(name, entry);
  }
  const collections = [...collectionMap.entries()]
    .map(([name, entry]) => ({
      name,
      count: entry.count,
      samples: [...entry.candidates]
        .sort(
          (a: any, b: any) =>
            (collectionRelevanceOrder[a.relevance] ?? 3) -
            (collectionRelevanceOrder[b.relevance] ?? 3),
        )
        .slice(0, 3)
        .map((place: any) => ({
          id: place.id,
          name: place.name,
          cityId: place.city_id ?? null,
        })),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"))
    .slice(0, 8);

  // Países con más ciudades visitadas: ciudades públicas del ámbito
  // todos/un viajero incluidas en viajes en curso o finalizados. Si la
  // consulta de enlaces falló, se degrada al total de ciudades por país.
  const visitedCitiesByCountry = new Map<string, number>();
  if (visitedCityIds) {
    for (const city of cities) {
      if (!city.country || !visitedCityIds.has(city.id)) continue;
      visitedCitiesByCountry.set(
        city.country,
        (visitedCitiesByCountry.get(city.country) ?? 0) + 1,
      );
    }
  }
  const countriesByVisitedCities = visitedCityIds
    ? [...visitedCitiesByCountry.entries()]
        .map(([country, count]) => ({ country, count }))
        .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country, "es"))
    : countries.map((c) => ({ country: c.country, count: c.cities }));

  // Viajes con más escalas: ciudades visitadas distintas en cada viaje
  // en curso o finalizado, contando solo ciudades públicas del ámbito.
  const publicCityIds = new Set(cities.map((c: any) => c.id));
  const tripsByStops = trips
    .map((t: any) => ({
      trip: t,
      stops: [...(visitedCitiesByTrip?.get(t.id) ?? [])].filter((id) =>
        publicCityIds.has(id),
      ).length,
    }))
    .filter(({ stops }) => stops > 0)
    .sort(
      (a, b) =>
        b.stops - a.stops || String(a.trip.name ?? "").localeCompare(String(b.trip.name ?? ""), "es"),
    )
    .slice(0, 5);

  const rankings: HomePageData["rankings"] = [
    {
      title: "Países con más ciudades visitadas",
      items: countriesByVisitedCities.slice(0, 5).map((c) => ({
        label: c.country,
        country: c.country,
        detail: `${c.count} ${c.count === 1 ? "ciudad" : "ciudades"}`,
        target: {
          to: "/explore/countries/$country",
          params: { country: c.country },
          search: { view: "table", countryTab: "cities" },
        },
      })),
    },
    {
      title: "Ciudades con más imprescindibles",
      items: oneDayOptions.slice(0, 5).map((o) => ({
        label: o.city.name,
        country: o.city.country ?? null,
        detail: `${essentialByCity.get(o.city.id)?.length ?? o.places.length} lugares`,
        target: {
          to: "/explore/cities/$id",
          params: { id: o.city.id },
          search: { placeId: undefined },
        },
      })),
    },
    {
      title: "Viajes con más escalas",
      items: tripsByStops.map(({ trip: t, stops }) => ({
        label: t.name,
        country: Array.isArray(t.countries) ? (t.countries[0] ?? null) : null,
        detail: `${stops} ${stops === 1 ? "ciudad" : "ciudades"}`,
        target: { to: "/explore/trip-overview/$id", params: { id: t.id } },
      })),
    },
    {
      title: "Lugares mejor valorados",
      items: [...places]
        .filter((p: any) => Number(p.google_rating) > 0)
        .sort((a: any, b: any) => Number(b.google_rating) - Number(a.google_rating))
        .slice(0, 5)
        .map((p: any) => ({
          label: p.name,
          country: cityCountryById.get(p.city_id) ?? null,
          detail: `${Number(p.google_rating).toLocaleString("es-ES")} en Google${cityNameById.get(p.city_id) ? ` · ${cityNameById.get(p.city_id)}` : ""}`,
          target: {
            to: "/explore/essential-places",
            search: { placeId: p.id, cityId: p.city_id ?? undefined },
          },
        })),
    },
  ].filter((ranking) => ranking.items.length > 0);

  const today = new Date();
  const dayOfYear = (d: Date) =>
    Math.floor((Date.UTC(2001, d.getMonth(), d.getDate()) - Date.UTC(2001, 0, 0)) / 86400000);
  const datedTrips = trips
    .map((trip: any) => ({ trip, start: trip.start_date ? new Date(trip.start_date) : null }))
    .filter(({ start }) => start && Number.isFinite(start.getTime()));
  const onThisDay = datedTrips
    .filter(
      ({ start }) =>
        start!.getMonth() === today.getMonth() &&
        start!.getDate() === today.getDate() &&
        start!.getFullYear() < today.getFullYear(),
    )
    .map(({ trip }) => withImage(trip, photoByTrip));
  const nearestTrip =
    onThisDay.length > 0 || datedTrips.length === 0
      ? null
      : withImage(
          [...datedTrips].sort((a, b) => {
            const dist = (d: Date) => {
              const diff = Math.abs(dayOfYear(d) - dayOfYear(today));
              return Math.min(diff, 365 - diff);
            };
            return dist(a.start!) - dist(b.start!);
          })[0].trip,
          photoByTrip,
        );

  return {
    counters,
    totals,
    favorites,
    mostVisitedCountries,
    featuredCities,
    countries,
    searchIndex: { trips, cities, places, restaurants, hotels, photoSiteIds, cityNameById, cityCountryById },
    oneDayOptions,
    oneDayAll,
    profileStats,
    collections,
    rankings,
    onThisDay,
    nearestTrip,
    failures,
  };
}
