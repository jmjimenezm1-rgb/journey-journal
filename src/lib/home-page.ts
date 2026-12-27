import { supabase } from "@/integrations/supabase/client";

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
}

export const DEFAULT_HOME_SETTINGS: HomePageSettings = {
  version: "new",
  heroSource: "saved",
  heroPhotoId: null,
  background: "beige",
  allTravelers: true,
  travelerUserId: null,
};

/** Nombre de usuario del administrador, viajero por defecto en Admin. */
export const DEFAULT_TRAVELER_USERNAME = "jmjimenezm1";

const SETTINGS_COLUMNS =
  "home_version,home_hero_source,home_hero_photo_id,home_background,home_all_travelers,home_traveler_user_id";

export async function fetchHomePageSettings(): Promise<HomePageSettings> {
  try {
    const { data, error } = await (supabase.from("home_media_settings") as any)
      .select(SETTINGS_COLUMNS)
      .eq("id", true)
      .maybeSingle();
    if (error || !data) return DEFAULT_HOME_SETTINGS;
    return {
      version: data.home_version === "original" ? "original" : "new",
      heroSource: data.home_hero_source === "gallery" ? "gallery" : "saved",
      heroPhotoId: data.home_hero_photo_id ?? null,
      background: data.home_background === "dark-brown" ? "dark-brown" : "beige",
      allTravelers: data.home_all_travelers !== false,
      travelerUserId: data.home_traveler_user_id ?? null,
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

export interface HomePageData {
  counters: { countries: number; trips: number; cities: number; places: number };
  favorites: HomeFavoriteLists;
  /** Índice por país: país -> nº de ciudades públicas. */
  countries: Array<{ country: string; cities: number }>;
  /** Datos públicos para el buscador global. */
  searchIndex: {
    trips: any[];
    cities: any[];
    places: any[];
    restaurants: any[];
    hotels: any[];
    photoSiteIds: Set<string>;
    cityNameById: Map<string, string>;
  };
  /** Ciudad con más lugares imprescindibles, para «Si solo tienes un día». */
  oneDay: { city: any; places: any[] } | null;
  /** Colecciones temáticas desde la categoría de los lugares. */
  collections: Array<{ name: string; count: number }>;
  /** Viajes públicos que empezaron tal día como hoy. */
  onThisDay: any[];
}

const isEssential = (row: any) => row.relevance === "imprescindible";
const isEssentialFiveStars = (row: any) => isEssential(row) && Number(row.rating ?? 0) === 5;

/**
 * Una única fuente para contadores, favoritos y buscador de la portada,
 * con el mismo criterio que Profile en modo público
 * (`src/routes/explore.profile.tsx` + `ProfileDashboard`):
 * favoritos = imprescindibles y, en lugares/restaurantes/hoteles, nota 5.
 */
export async function fetchHomePageData(userId: string | null): Promise<HomePageData> {
  const [cities, trips, places, restaurants, hotels, photos] = await Promise.all([
    fetchAllPublicRows("cities", "id,user_id,name,country,relevance,cover_url", userId),
    fetchAllPublicRows("trips", "id,user_id,name,countries,relevance,cover_url,start_date", userId),
    // Profile ordena los lugares por fecha de creación: los «primeros» de
    // la lista son los primeros que aparecen allí.
    fetchAllPublicRows(
      "places",
      "id,user_id,name,city_id,relevance,rating,cover_url,categoria,category,created_at",
      userId,
      "created_at",
    ),
    fetchAllPublicRows(
      "restaurants",
      "id,user_id,name,city_id,relevance,rating,cover_url,cuisine",
      userId,
    ),
    fetchAllPublicRows("hotels", "id,user_id,name,city_id,relevance,rating,cover_url", userId),
    fetchAllPublicRows("photos", "id,site_id", userId),
  ]);

  const cityNameById = new Map(cities.map((c: any) => [c.id, c.name]));
  const photoSiteIds = new Set(photos.map((p: any) => p.site_id).filter(Boolean) as string[]);

  const counters = {
    countries: new Set([
      ...cities.map((c: any) => c.country).filter(Boolean),
      ...trips.flatMap((t: any) => (Array.isArray(t.countries) ? t.countries : [])),
    ]).size,
    trips: trips.length,
    cities: cities.length,
    places: places.filter(isEssentialFiveStars).length,
  };

  const favorites: HomeFavoriteLists = {
    trips: trips
      .filter(isEssential)
      .sort(
        (a: any, b: any) =>
          String(a.countries?.[0] ?? "").localeCompare(String(b.countries?.[0] ?? ""), "es") ||
          String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
      )
      .slice(0, 10),
    cities: cities
      .filter(isEssential)
      .sort(
        (a: any, b: any) =>
          String(a.country ?? "").localeCompare(String(b.country ?? ""), "es") ||
          String(a.name ?? "").localeCompare(String(b.name ?? ""), "es"),
      )
      .slice(0, 10),
    places: places.filter(isEssentialFiveStars).slice(0, 10),
    restaurants: restaurants.filter(isEssentialFiveStars).slice(0, 5),
    hotels: hotels.filter(isEssentialFiveStars).slice(0, 5),
  };

  const countryCounts = new Map<string, number>();
  for (const city of cities) {
    if (city.country) countryCounts.set(city.country, (countryCounts.get(city.country) ?? 0) + 1);
  }
  const countries = [...countryCounts.entries()]
    .map(([country, count]) => ({ country, cities: count }))
    .sort((a, b) => b.cities - a.cities || a.country.localeCompare(b.country, "es"));

  const essentialByCity = new Map<string, any[]>();
  for (const place of places.filter(isEssentialFiveStars)) {
    if (!place.city_id) continue;
    const list = essentialByCity.get(place.city_id) ?? [];
    list.push(place);
    essentialByCity.set(place.city_id, list);
  }
  let oneDay: HomePageData["oneDay"] = null;
  for (const [cityId, cityPlaces] of essentialByCity) {
    const city = cities.find((c: any) => c.id === cityId);
    if (!city) continue;
    if (!oneDay || cityPlaces.length > oneDay.places.length) {
      oneDay = { city, places: cityPlaces.slice(0, 5) };
    }
  }

  const collectionCounts = new Map<string, number>();
  for (const place of places) {
    const name = String(place.categoria ?? place.category ?? "").trim();
    if (name) collectionCounts.set(name, (collectionCounts.get(name) ?? 0) + 1);
  }
  const collections = [...collectionCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"))
    .slice(0, 8);

  const today = new Date();
  const onThisDay = trips.filter((trip: any) => {
    if (!trip.start_date) return false;
    const start = new Date(trip.start_date);
    return (
      Number.isFinite(start.getTime()) &&
      start.getMonth() === today.getMonth() &&
      start.getDate() === today.getDate() &&
      start.getFullYear() < today.getFullYear()
    );
  });

  return {
    counters,
    favorites,
    countries,
    searchIndex: { trips, cities, places, restaurants, hotels, photoSiteIds, cityNameById },
    oneDay,
    collections,
    onThisDay,
  };
}
