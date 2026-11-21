import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { HeicImage } from "@/components/HeicImage";
import { InstagramEmbeds } from "@/components/InstagramEmbeds";
import { MediaLightboxGrid } from "@/components/MediaViewer";
import { CopyPublicButton } from "@/components/CopyPublicButton";
import { ArrowLeft, Calendar, MapPin, Plane, Wallet, Globe2 } from "lucide-react";

export const Route = createFileRoute("/explore/trips/$id")({
  head: () => ({ meta: [{ title: "Viaje · Atlas" }] }),
  ssr: false,
  component: PublicTripDetail,
});

const STATUS_LABEL: Record<string, string> = { planned: "Planificado", ongoing: "En curso", finished: "Finalizado" };

function PublicTripDetail() {
  const { id } = Route.useParams();

  const { data: trip, isLoading } = useQuery({
    queryKey: ["public-trip", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("trips").select("id,name,countries,start_date,end_date,status,description,budget,tags,cover_url,km_avion,veces_visitado,relevance,visibility,copied_from_trip_id").eq("id", id).eq("visibility", "public").maybeSingle();
      return data;
    },
  });

  const { data: photos } = useQuery({
    queryKey: ["public-trip-photos", id],
    queryFn: async () => (await supabase.from("photos").select("id,storage_path,url,caption,category,city_id,trip_id,site_id,site_name,site_type,created_at,taken_at,is_cover,is_favorite,visibility")
      .eq("trip_id", id).eq("visibility", "public")
      .order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(18)).data ?? [],
  });

  const { data: tripCities } = useQuery({
    queryKey: ["public-trip-cities", id],
    queryFn: async () => {
      const { data } = await supabase.from("trip_cities")
        .select("position, cities(id,name,country,visibility)")
        .eq("trip_id", id).order("position");
      return (data ?? []) as any[];
    },
  });

  if (isLoading) return <div className="min-h-screen bg-background"><SiteHeader /><p className="container mx-auto px-6 pt-32 text-muted-foreground">Cargando…</p></div>;
  if (!trip) return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container mx-auto px-6 pt-32 text-center">
        <p className="text-muted-foreground">Este viaje no existe o no es público.</p>
        <Link to="/explore/trips" className="mt-4 inline-block text-primary underline">Ver viajes públicos</Link>
      </div>
    </div>
  );

  const favorite = (photos ?? []).find((p: any) => p.is_favorite) ?? null;
  const visibleCountries = (trip.countries ?? []).map((country) => String(country).trim()).filter(Boolean);
  const visibleTags = (trip.tags ?? []).map((tag) => String(tag).trim()).filter(Boolean);
  const visibleDates = [trip.start_date, trip.end_date].filter(Boolean).map((date) => new Date(date as string).toLocaleDateString());

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="bg-ink">
        <div className="container mx-auto px-6 pb-12 pt-28">
          <Link to="/explore/trips" className="inline-flex items-center gap-2 text-sm text-cream/80 hover:text-cream">
            <ArrowLeft className="h-4 w-4" /> Volver a viajes
          </Link>
        </div>
      </div>
      <main className="container mx-auto -mt-6 px-6 pb-16">
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
          <div className="relative aspect-[21/9] bg-gradient-to-br from-secondary to-clay">
            {favorite ? (
              <HeicImage storagePath={favorite.storage_path} alt={trip.name} className="h-full w-full object-cover" />
            ) : trip.cover_url ? (
              <img src={trip.cover_url} alt={trip.name} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-primary"><Plane className="h-16 w-16" /></div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
            <div className="absolute bottom-0 left-0 p-8">
              <span className="rounded-full bg-cream/90 px-3 py-1 text-xs font-medium text-ink">{STATUS_LABEL[trip.status]}</span>
              <h1 className="mt-3 max-w-full break-words font-display text-xl font-bold leading-tight text-cream sm:text-2xl md:text-3xl">{trip.name}</h1>
              {visibleCountries.length > 0 && (
                <p className="mt-2 flex items-center gap-1.5 text-cream/90"><MapPin className="h-4 w-4" />{visibleCountries.join(" · ")}</p>
              )}
            </div>
          </div>
          <div className="grid gap-6 p-8 md:grid-cols-3">
            {visibleDates.length > 0 && <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Fechas</p>
              <p className="mt-1 flex items-center gap-1.5 font-medium"><Calendar className="h-4 w-4" />{visibleDates.join(" → ")}</p>
            </div>}
            {Number(trip.budget) > 0 && <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Presupuesto</p>
              <p className="mt-1 flex items-center gap-1.5 font-medium"><Wallet className="h-4 w-4" />{trip.budget} €</p>
            </div>}
            {visibleTags.length > 0 && <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Etiquetas</p>
              <p className="mt-1 font-medium">{visibleTags.join(", ")}</p>
            </div>}
          </div>
          {trip.description && (
            <div className="border-t border-border px-8 py-6">
              <p className="leading-relaxed text-foreground/90">{trip.description}</p>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <CopyPublicButton kind="trip" id={id} />
          <Link to="/explore/map" search={{ trip: id } as any} className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent">
            <Globe2 className="h-4 w-4" /> Ver ciudades en el mapa
          </Link>
        </div>

        {tripCities && tripCities.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 font-display text-2xl font-semibold">Itinerario</h2>
            <ol className="space-y-2">
              {tripCities.map((r: any, idx: number) => (
                <li key={r.position} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    {r.cities?.visibility === "public" ? (
                      <Link to="/explore/cities/$id" params={{ id: r.cities.id }} search={{ placeId: undefined }} className="block truncate font-medium hover:text-primary">{r.cities.name}</Link>
                    ) : (
                      <span className="truncate font-medium text-muted-foreground">{r.cities?.name ?? "Ciudad"}</span>
                    )}
                    {r.cities?.country && <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{r.cities.country}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {photos && photos.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 font-display text-2xl font-semibold">Fotografías</h2>
            <MediaLightboxGrid items={photos.map((p: any) => ({ id: p.id, kind: "photo" as const, storage_path: p.storage_path, caption: p.caption }))} />
          </section>
        )}

        <div className="mt-10">
          <InstagramEmbeds tripId={id} canEdit={false} />
        </div>
      </main>
    </div>
  );
}
