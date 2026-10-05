import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Camera, Globe2, Landmark, MapPin, Plane, Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { ProfileDashboard, type ProfileDashboardData } from "@/routes/_authenticated/profile";
import { cityDaysMap, type ProfileLite } from "@/lib/profile-stats";

export const Route = createFileRoute("/explore/profile")({
  head: () => ({ meta: [{ title: "Diario de nuestros viajeros · Atlas" }] }),
  ssr: false,
  component: PublicProfilePage,
});

async function loadPublicDashboard() {
  const publicKmFields = ["km_tren", "km_autobus", "km_coche", "km_metro", "km_barco", "km_andando", "km_bicicleta"] as const;
  const [cities, trips, places, restaurants, hotels, photos, instagram, profiles] = await Promise.all([
    supabase.from("cities").select("id,user_id,name,country,dias,relevance").eq("visibility", "public"),
    supabase.from("trips").select("id,user_id,name,countries,veces_visitado,km_avion,relevance").eq("visibility", "public"),
    supabase.from("places").select("id,name,city_id,relevance,rating,created_at").eq("visibility", "public"),
    supabase.from("restaurants").select("id,name,city_id,relevance"),
    supabase.from("hotels").select("id,name,city_id,relevance"),
    supabase.from("photos").select("id", { count: "exact", head: true }).eq("visibility", "public"),
    supabase.from("instagram_embeds").select("id", { count: "exact", head: true }).eq("visibility", "public"),
    supabase.from("profiles").select(["id", "birth_date", "birth_city", "residence_city", "residence_country", "residence_records", ...publicKmFields].join(",")),
  ]);
  const firstError = [cities, trips, places, restaurants, hotels, photos, instagram, profiles].find((result) => result.error)?.error;
  if (firstError) throw firstError;

  const profilesByUser = new Map((profiles.data ?? []).map((profile: any) => [profile.id, profile as ProfileLite]));
  const citiesByUser = new Map<string, any[]>();
  for (const city of cities.data ?? []) {
    const userCities = citiesByUser.get(city.user_id) ?? [];
    userCities.push(city);
    citiesByUser.set(city.user_id, userCities);
  }
  const publicCitiesWithUserStats = (cities.data ?? []).map((city: any) => {
    const userCities = citiesByUser.get(city.user_id) ?? [city];
    const profile = profilesByUser.get(city.user_id);
    const calculated = cityDaysMap(
      userCities.map((item: any) => ({ id: item.id, name: item.name, country: item.country, dias: item.dias })),
      profile,
    );
    return { ...city, dias: calculated.get(city.id) ?? 0 };
  });

  const dayMs = 86_400_000;
  const livedDays = (profiles.data ?? []).reduce((sum: number, profile: any) => {
    if (!profile.birth_date) return sum;
    const birth = new Date(profile.birth_date).getTime();
    return Number.isFinite(birth) ? sum + Math.max(0, Math.floor((Date.now() - birth) / dayMs)) : sum;
  }, 0);
  const publicKms = publicKmFields.map((key) => ({
    key: key.replace(/^km_/, ""),
    km: (profiles.data ?? []).reduce((sum: number, profile: any) => sum + Math.max(0, Number(profile[key] ?? 0) || 0), 0),
  }));

  const publicPlaces = places.data ?? [];
  const publicCityIds = new Set(publicCitiesWithUserStats.map((city: any) => city.id));
  const cityIds = [...new Set(publicPlaces.map((place: any) => place.city_id).filter(Boolean))];
  const placeCities = cityIds.length
    ? (await supabase.from("cities").select("id,name,country").eq("visibility", "public").in("id", cityIds)).data ?? []
    : [];

  const data: ProfileDashboardData = {
    cities: publicCitiesWithUserStats,
    trips: trips.data ?? [],
    favs: [],
    places: publicPlaces,
    rests: (restaurants.data ?? []).filter((restaurant: any) => publicCityIds.has(restaurant.city_id)),
    hotels: (hotels.data ?? []).filter((hotel: any) => publicCityIds.has(hotel.city_id)),
    placeCities,
    livedDays,
  };
  return {
    data,
    counts: {
      countries: new Set([
        ...publicCitiesWithUserStats.map((city: any) => city.country).filter(Boolean),
        ...(trips.data ?? []).flatMap((trip: any) => Array.isArray(trip.countries) ? trip.countries : []),
      ]).size,
      trips: trips.data?.length ?? 0,
      cities: publicCitiesWithUserStats.length,
      places: publicPlaces.filter((place: any) => place.relevance === "imprescindible" && Number(place.rating ?? 0) === 5).length,
      photos: photos.count ?? 0,
      instagram: instagram.count ?? 0,
    },
    kms: publicKms,
  };
}

function PublicProfilePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["public-profile-dashboard"], queryFn: loadPublicDashboard });
  if (isLoading) return <><SiteHeader /><main className="mx-auto max-w-5xl px-4 py-10 text-muted-foreground">Cargando el diario de nuestros viajeros…</main></>;
  if (error || !data) return <><SiteHeader /><main className="mx-auto max-w-5xl px-4 py-10 text-destructive">No se pudieron cargar las estadísticas públicas.</main></>;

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
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col space-y-6 px-2 py-6 sm:px-4 lg:space-y-10">
        <header>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Atlas público</p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">El diario de nuestros viajeros</h1>
          <div className="mt-4 flex flex-wrap gap-3">
            {counters.map(([Icon, label, value]) => <div key={label} className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm shadow-soft"><Icon className="h-4 w-4 text-primary" /><span>{value.toLocaleString("es-ES")} {label.toLocaleLowerCase()}</span></div>)}
          </div>
        </header>
        <ProfileDashboard profile={null} kms={data.kms} publicMode publicData={data.data} />
      </main>
    </>
  );
}
