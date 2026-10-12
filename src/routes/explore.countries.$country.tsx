import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ArrowLeft, Camera, Landmark, MapPin, Plane } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/explore/countries/$country")({
  validateSearch: (search: Record<string, unknown>) => ({
    countryTab:
      search.countryTab === "cities" ||
      search.countryTab === "places" ||
      search.countryTab === "images"
        ? search.countryTab
        : "trips",
  }),
  ssr: false,
  component: PublicCountryDetail,
});

function PublicCountryDetail() {
  const { country } = Route.useParams();
  const { countryTab } = Route.useSearch();
  const navigate = useNavigate();
  const { data: trips = [] } = useQuery({
    queryKey: ["public-country-trips", country],
    queryFn: async () =>
      (
        await supabase
          .from("trips")
          .select("id,name,description,start_date,veces_visitado")
          .eq("visibility", "public")
          .contains("countries", [country])
          .order("start_date", { ascending: false })
      ).data ?? [],
  });
  const { data: cities = [] } = useQuery({
    queryKey: ["public-country-cities", country],
    queryFn: async () =>
      (
        await supabase
          .from("cities")
          .select("id,name,country,description,dias")
          .eq("visibility", "public")
          .ilike("country", country)
          .order("name")
      ).data ?? [],
  });
  const cityIds = useMemo(() => cities.map((city: any) => city.id), [cities]);
  const { data: places = [] } = useQuery({
    queryKey: ["public-country-places", cityIds],
    enabled: cityIds.length > 0,
    queryFn: async () =>
      (
        await supabase
          .from("places")
          .select("id,name,description,city_id,relevance,rating")
          .eq("visibility", "public")
          .in("city_id", cityIds)
          .order("rating", { ascending: false })
      ).data ?? [],
  });
  const { data: photos = [] } = useQuery({
    queryKey: ["public-country-photos", cityIds],
    enabled: cityIds.length > 0,
    queryFn: async () =>
      (
        await supabase
          .from("photos")
          .select("id,caption,city_id,storage_path,created_at")
          .eq("visibility", "public")
          .in("city_id", cityIds)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });
  const tabs = [
    ["trips", "Viajes", Plane],
    ["cities", "Ciudades", MapPin],
    ["places", "Lugares", Landmark],
    ["images", "Imágenes", Camera],
  ] as const;
  const cityName = new Map(cities.map((city: any) => [city.id, city.name]));
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="container mx-auto space-y-6 px-4 pb-12 pt-24 sm:px-6">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label="Volver">
            <a href="/explore/countries">
              <ArrowLeft className="h-5 w-5" />
            </a>
          </Button>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-primary">País público</p>
            <h1 className="font-display text-3xl font-bold">{country}</h1>
          </div>
        </div>
        <nav className="flex flex-wrap gap-2 border-b border-border pb-3">
          {tabs.map(([value, label, Icon]) => (
            <Button
              key={value}
              asChild
              variant={countryTab === value ? "default" : "outline"}
              size="sm"
            >
              <button
                type="button"
                onClick={() =>
                  navigate({
                    to: "/explore/countries/$country",
                    params: { country },
                    search: { countryTab: value } as any,
                  })
                }
                className="inline-flex items-center"
              >
                <Icon className="mr-2 h-4 w-4" />
                {label}
              </button>
            </Button>
          ))}
        </nav>
        {countryTab === "trips" && (
          <section className="grid gap-4 sm:grid-cols-2">
            {trips.map((trip: any) => (
              <Link
                key={trip.id}
                to="/explore/trips/$id"
                params={{ id: trip.id }}
                className="rounded-2xl border border-border bg-card p-5 shadow-sm hover:border-primary"
              >
                <h2 className="font-semibold">{trip.name}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {trip.description || "Sin descripción"}
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  {trip.start_date ? new Date(trip.start_date).getFullYear() : "—"} ·{" "}
                  {trip.veces_visitado ?? 0} visitas
                </p>
              </Link>
            ))}
          </section>
        )}
        {countryTab === "cities" && (
          <section className="grid gap-4 sm:grid-cols-2">
            {cities.map((city: any) => (
              <Link
                key={city.id}
                to="/explore/cities/$id"
                params={{ id: city.id }}
                search={{ tab: "places" } as any}
                className="rounded-2xl border border-border bg-card p-5 shadow-sm hover:border-primary"
              >
                <h2 className="font-semibold">{city.name}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {city.description || "Sin descripción"}
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  {Number(city.dias ?? 0) || 0} días
                </p>
              </Link>
            ))}
          </section>
        )}
        {countryTab === "places" && (
          <section className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left">
                <tr>
                  <th className="p-3">Lugar</th>
                  <th className="p-3">Ciudad</th>
                  <th className="p-3">Categoría</th>
                  <th className="p-3">Valoración</th>
                </tr>
              </thead>
              <tbody>
                {places.map((place: any) => (
                  <tr key={place.id} className="border-t border-border/60">
                    <td className="p-3">
                      <Link
                        className="font-medium hover:text-primary"
                        to="/explore/essential-places"
                        search={{ placeId: place.id, cityId: place.city_id }}
                      >
                        {place.name}
                      </Link>
                    </td>
                    <td className="p-3">{cityName.get(place.city_id) || "—"}</td>
                    <td className="p-3">{place.relevance || "—"}</td>
                    <td className="p-3">{place.rating ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {countryTab === "images" && (
          <section className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left">
                <tr>
                  <th className="p-3">Imagen</th>
                  <th className="p-3">Ciudad</th>
                  <th className="p-3">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {photos.map((photo: any) => (
                  <tr key={photo.id} className="border-t border-border/60">
                    <td className="p-3">
                      <Link
                        className="hover:text-primary"
                        to="/explore/gallery"
                        search={{ q: undefined, site: photo.id }}
                      >
                        {photo.caption || "Fotografía"}
                      </Link>
                    </td>
                    <td className="p-3">{cityName.get(photo.city_id) || "—"}</td>
                    <td className="p-3">
                      {photo.created_at
                        ? new Date(photo.created_at).toLocaleDateString("es-ES")
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
