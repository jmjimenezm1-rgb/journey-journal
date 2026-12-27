import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Camera, Globe2, Landmark, MapPin, Plane, Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { BackButton } from "@/components/BackButton";
import { ProfileDashboard, type ProfileDashboardData } from "@/routes/_authenticated/profile";
import { cityDaysMap, norm } from "@/lib/profile-stats";
import { fetchPublicTravelerId } from "@/lib/home-page";

export const Route = createFileRoute("/explore/profile")({
  head: () => ({ meta: [{ title: "Diario de nuestros viajeros · Travesías" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    userId: typeof search.userId === "string" ? search.userId : undefined,
  }),
  ssr: false,
  component: PublicProfilePage,
});

const PUBLIC_PAGE_SIZE = 1000;

async function fetchAllPublicRows(table: string, select: string, publicVisibility = false, userId?: string) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += PUBLIC_PAGE_SIZE) {
    let query = (supabase.from(table as any) as any)
      .select(select)
      .range(offset, offset + PUBLIC_PAGE_SIZE - 1);
    if (publicVisibility) query = query.eq("visibility", "public");
    if (userId) query = query.eq(table === "profiles" ? "id" : "user_id", userId);
    const { data, error } = await query;
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PUBLIC_PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

async function fetchPublicTripCityLinks(tripIds: string[]) {
  const rows: Array<{ city_id: string; trip_id: string }> = [];
  for (let offset = 0; ; offset += PUBLIC_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("trip_cities")
      .select("city_id,trip_id")
      .in("trip_id", tripIds)
      .range(offset, offset + PUBLIC_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if (!data || data.length < PUBLIC_PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

async function loadPublicDashboard(userId?: string) {
  const publicKmFields = [
    "km_tren",
    "km_autobus",
    "km_coche",
    "km_metro",
    "km_barco",
    "km_andando",
    "km_bicicleta",
  ] as const;
  const [cities, trips, places, restaurants, hotels, photos, instagram, profiles] =
    await Promise.all([
      fetchAllPublicRows("cities", "id,user_id,name,country,dias,relevance", true, userId),
      fetchAllPublicRows(
        "trips",
        "id,user_id,name,countries,veces_visitado,km_avion,relevance",
        true,
        userId,
      ),
      fetchAllPublicRows("places", "id,name,city_id,relevance,rating,created_at", true, userId),
      fetchAllPublicRows("restaurants", "id,name,city_id,relevance,rating", true, userId),
      fetchAllPublicRows("hotels", "id,name,city_id,relevance,rating", true, userId),
      (userId ? supabase.from("photos").select("id", { count: "exact", head: true }).eq("user_id", userId) : supabase
        .from("photos")
        .select("id", { count: "exact", head: true })).eq("visibility", "public"),
      (userId ? supabase.from("instagram_embeds").select("id", { count: "exact", head: true }).eq("user_id", userId) : supabase
        .from("instagram_embeds")
        .select("id", { count: "exact", head: true })).eq("visibility", "public"),
      fetchAllPublicRows(
        "profiles",
        [
          "id",
          "display_name",
          "avatar_url",
          "birth_date",
          "birth_city",
          "residence_city",
          "residence_country",
          "residence_records",
          ...publicKmFields,
          "public_profile",
        ].join(","),
        false,
        userId,
      ),
    ]);
  const firstError = [cities, trips, places, restaurants, hotels, photos, instagram, profiles].find(
    (result) => result.error,
  )?.error;
  if (firstError) throw firstError;

  // En la vista pública solo se suman los días registrados en cada ciudad.
  // No se incorporan los días de nacimiento/residencia calculados en Profile.
  const publicCitiesWithUserStats = cities.data ?? [];
  const publicTripIds = new Set((trips.data ?? []).map((trip: any) => trip.id));
  const tripCities = publicTripIds.size
    ? await fetchPublicTripCityLinks([...publicTripIds])
    : { data: [], error: null };
  if (tripCities.error) throw tripCities.error;
  const publicCityIdsFromTrips = new Set(
    (tripCities.data ?? [])
      .filter((link: any) => publicTripIds.has(link.trip_id))
      .map((link: any) => link.city_id),
  );
  const publicCitiesInTrips = publicCitiesWithUserStats.filter((city: any) =>
    publicCityIdsFromTrips.has(city.id),
  );
  const visitingDays = (profiles.data ?? []).reduce((sum: number, profile: any) => {
    const userCities = publicCitiesInTrips.filter((city: any) => city.user_id === profile.id);
    if (!userCities.length) return sum;
    const daysByCity = cityDaysMap(userCities, profile);
    const total = userCities.reduce((citySum: number, city: any) =>
      citySum + (daysByCity.get(city.id) ?? 0), 0);
    const residenceCity = profile.residence_city || profile.birth_city;
    const residenceCountry = profile.residence_country;
    const residence = userCities.reduce((citySum: number, city: any) => {
      const sameCity = residenceCity && norm(city.name) === norm(residenceCity);
      const sameCountry = !residenceCountry || norm(city.country) === norm(residenceCountry);
      return sameCity && sameCountry ? citySum + (daysByCity.get(city.id) ?? 0) : citySum;
    }, 0);
    return sum + Math.max(0, total - residence);
  }, 0);

  const dayMs = 86_400_000;
  const livedDays = (profiles.data ?? []).reduce((sum: number, profile: any) => {
    if (!profile.birth_date) return sum;
    const birth = new Date(profile.birth_date).getTime();
    return Number.isFinite(birth)
      ? sum + Math.max(0, Math.floor((Date.now() - birth) / dayMs))
      : sum;
  }, 0);
  const publicKms = publicKmFields.map((key) => ({
    key: key.replace(/^km_/, ""),
    km: (profiles.data ?? []).reduce(
      (sum: number, profile: any) => sum + Math.max(0, Number(profile[key] ?? 0) || 0),
      0,
    ),
  }));

  const publicPlaces = places.data ?? [];
  const publicCityIds = new Set(publicCitiesWithUserStats.map((city: any) => city.id));
  const cityIds = [
    ...new Set(
      [
        ...publicPlaces.map((place: any) => place.city_id),
        ...(restaurants.data ?? []).map((restaurant: any) => restaurant.city_id),
        ...(hotels.data ?? []).map((hotel: any) => hotel.city_id),
      ].filter(Boolean),
    ),
  ];
  const placeCities = cityIds.length
    ? ((
        await supabase
          .from("cities")
          .select("id,name,country")
          .eq("visibility", "public")
          .in("id", cityIds)
      ).data ?? [])
    : [];

  const data: ProfileDashboardData = {
    cities: publicCitiesWithUserStats,
    trips: trips.data ?? [],
    favs: [],
    places: publicPlaces,
    rests: (restaurants.data ?? []).filter((restaurant: any) =>
      publicCityIds.has(restaurant.city_id),
    ),
    hotels: (hotels.data ?? []).filter((hotel: any) => publicCityIds.has(hotel.city_id)),
    placeCities,
    livedDays,
    visitingDays,
    userCount: profiles.data?.length ?? 0,
  };
  return {
    data,
    counts: {
      countries: new Set([
        ...publicCitiesWithUserStats.map((city: any) => city.country).filter(Boolean),
        ...(trips.data ?? []).flatMap((trip: any) =>
          Array.isArray(trip.countries) ? trip.countries : [],
        ),
      ]).size,
      trips: trips.data?.length ?? 0,
      cities: publicCitiesWithUserStats.length,
      places: publicPlaces.filter(
        (place: any) => place.relevance === "imprescindible" && Number(place.rating ?? 0) === 5,
      ).length,
      photos: photos.count ?? 0,
      instagram: instagram.count ?? 0,
    },
    kms: publicKms,
  };
}

function PublicProfilePage() {
  const { userId } = Route.useSearch();
  // Coherencia con la portada: sin viajero explícito en la URL, se aplica
  // el parámetro de Admin (un viajero concreto o todos los viajeros).
  const { data: adminTravelerId, isLoading: travelerLoading } = useQuery({
    queryKey: ["public-traveler-id"],
    queryFn: fetchPublicTravelerId,
    enabled: !userId,
  });
  const effectiveUserId = userId ?? adminTravelerId ?? undefined;
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-profile-dashboard", effectiveUserId],
    queryFn: () => loadPublicDashboard(effectiveUserId),
    enabled: Boolean(userId) || !travelerLoading,
  });
  if (isLoading || (!userId && travelerLoading))
    return (
      <>
        <SiteHeader showBack={false} />
        <main className="mx-auto max-w-5xl px-4 pb-10 pt-24 text-muted-foreground">
          Cargando el diario de nuestros viajeros…
        </main>
      </>
    );
  if (error || !data)
    return (
      <>
        <SiteHeader showBack={false} />
        <main className="mx-auto max-w-5xl px-4 pb-10 pt-24 text-destructive">
          No se pudieron cargar las estadísticas públicas.
        </main>
      </>
    );

  const counters = [
    [Globe2, "Países", data.counts.countries],
    [Plane, "Viajes", data.counts.trips],
    [MapPin, "Ciudades", data.counts.cities],
    [Landmark, "Lugares", data.counts.places],
    [Camera, "Fotografías", data.counts.photos],
    [Instagram, "Instagram", data.counts.instagram],
  ] as const;

  return (
    <>
      <SiteHeader showBack={false} />
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col space-y-6 px-2 pb-6 pt-24 sm:px-4 lg:space-y-10">
        <div>
          <BackButton className="border-primary/40 text-primary hover:bg-secondary" />
        </div>
        <header>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">TRAVESÍAS</p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
            El diario de nuestros viajeros
          </h1>
          <div className="mt-4 flex flex-wrap gap-3">
            {counters.map(([Icon, label, value]) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm shadow-soft"
              >
                <Icon className="h-4 w-4 text-primary" />
                <span>
                  {value.toLocaleString("es-ES")} {label.toLocaleLowerCase()}
                </span>
              </div>
            ))}
          </div>
        </header>
        <ProfileDashboard profile={null} kms={data.kms} publicMode publicData={data.data} />
      </main>
    </>
  );
}
