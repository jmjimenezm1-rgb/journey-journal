import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { Globe } from "lucide-react";

export const Route = createFileRoute("/explore/map")({
  head: () => ({ meta: [{ title: "Mapa público · Atlas" }] }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    trip: typeof s.trip === "string" ? s.trip : undefined,
    city: typeof s.city === "string" ? s.city : undefined,
  }),
  component: PublicMapPage,
});

const BROWSER_KEY = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined;
const TRACKING_ID = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID as string | undefined;

let mapsLoader: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if ((window as any).google?.maps) return Promise.resolve();
  if (mapsLoader) return mapsLoader;
  if (!BROWSER_KEY) return Promise.reject(new Error("Falta clave Google Maps"));
  mapsLoader = new Promise<void>((resolve, reject) => {
    (window as any).__initAtlasPublicMap = () => resolve();
    const s = document.createElement("script");
    const ch = TRACKING_ID ? `&channel=${TRACKING_ID}` : "";
    s.src = `https://maps.googleapis.com/maps/api/js?key=${BROWSER_KEY}&loading=async&callback=__initAtlasPublicMap${ch}`;
    s.async = true;
    s.onerror = () => reject(new Error("Error cargando Google Maps"));
    document.head.appendChild(s);
  });
  return mapsLoader;
}

function PublicMapPage() {
  const { trip: tripFilter, city: cityFilter } = Route.useSearch();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);

  const { data: tripCityIds } = useQuery({
    queryKey: ["public-trip-city-ids", tripFilter],
    enabled: !!tripFilter,
    queryFn: async () =>
      (await supabase.from("trip_cities").select("city_id").eq("trip_id", tripFilter!)).data?.map((r: any) => r.city_id) ?? [],
  });

  const { data: cities } = useQuery({
    queryKey: ["public-cities-map", tripFilter, cityFilter, tripCityIds],
    enabled: !tripFilter || !!tripCityIds,
    queryFn: async () => {
      let q = supabase.from("cities").select("id,name,country,lat,lng").eq("visibility", "public");
      if (cityFilter) q = q.eq("id", cityFilter);
      else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("id", tripCityIds);
      }
      return (await q).data ?? [];
    },
  });

  const cityPoints = (cities ?? []).filter((c: any) => c.lat != null && c.lng != null);

  useEffect(() => {
    let cancelled = false;
    const markers: any[] = [];
    loadMaps()
      .then(() => {
        if (cancelled || !containerRef.current) return;
        const g = (window as any).google;
        if (!mapRef.current) {
          mapRef.current = new g.maps.Map(containerRef.current, {
            center: { lat: 20, lng: 0 },
            zoom: 2,
            streetViewControl: false,
            mapTypeControl: false,
          });
        }
        cityPoints.forEach((c: any) => {
          const m = new g.maps.Marker({
              position: { lat: Number(c.lat), lng: Number(c.lng) },
              map: mapRef.current,
              title: `${c.name} · ${c.country}`,
          });
          m.addListener("click", () => navigate({ to: "/explore/cities/$id", params: { id: c.id }, search: { placeId: undefined } }));
          markers.push(m);
        });
      })
      .catch((e) => console.error(e));
    return () => {
      cancelled = true;
      markers.forEach((m) => m.setMap(null));
    };
  }, [cityPoints.length]);

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />
        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
            Mapamundi{tripFilter ? " · viaje" : cityFilter ? " · ciudad" : " público"}
          </h1>
          <p className="mt-3 max-w-2xl text-cream/75">
            <Globe className="inline h-4 w-4" /> {cityPoints.length} ciudades compartidas
            {(tripFilter || cityFilter) && (
              <> · <a href="/explore/map" className="underline">Ver todo</a></>
            )}
          </p>
        </div>
      </div>
      <main className="container mx-auto px-6 py-12">
        <div
          ref={containerRef}
          className="h-[calc(100vh-320px)] min-h-[500px] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-soft"
        />
        {!BROWSER_KEY && <p className="mt-4 text-sm text-destructive">Falta la clave del navegador de Google Maps.</p>}
      </main>
    </div>
  );
}