import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { Globe, Maximize2, Minimize2 } from "lucide-react";

export const Route = createFileRoute("/explore/map")({
  head: () => ({ meta: [{ title: "Mapa público · Atlas" }] }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    trip: typeof s.trip === "string" ? s.trip : undefined,
    city: typeof s.city === "string" ? s.city : undefined,
  }),
  component: PublicMapPage,
});

const BROWSER_KEY = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as
  | string
  | undefined;
const TRACKING_ID = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID as
  | string
  | undefined;

function isTouchMapDevice() {
  return (
    typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0)
  );
}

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
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (mapRef.current && (window as any).google?.maps?.event) {
        (window as any).google.maps.event.trigger(mapRef.current, "resize");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isMapFullscreen]);

  const { data: tripCityIds } = useQuery({
    queryKey: ["public-trip-city-ids", tripFilter],
    enabled: !!tripFilter,
    queryFn: async () =>
      (await supabase.from("trip_cities").select("city_id").eq("trip_id", tripFilter!)).data?.map(
        (r: any) => r.city_id,
      ) ?? [],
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
        const touchDevice = isTouchMapDevice();
        const infoWindow = touchDevice ? new g.maps.InfoWindow() : null;
        const showMobilePopup = (marker: any, title: string, action: () => void) => {
          if (!infoWindow) return action();
          const content = document.createElement("button");
          content.type = "button";
          content.textContent = title;
          content.style.cursor = "pointer";
          content.style.fontWeight = "600";
          content.style.padding = "8px 10px";
          content.style.border = "0";
          content.style.background = "transparent";
          content.addEventListener("click", action);
          infoWindow.setContent(content);
          infoWindow.open({ map: mapRef.current, anchor: marker });
        };
        if (!mapRef.current) {
          mapRef.current = new g.maps.Map(containerRef.current, {
            center: { lat: 20, lng: 0 },
            zoom: 2,
            streetViewControl: false,
            mapTypeControl: false,
            fullscreenControl: false,
          });
        }
        cityPoints.forEach((c: any) => {
          const m = new g.maps.Marker({
            position: { lat: Number(c.lat), lng: Number(c.lng) },
            map: mapRef.current,
            title: `${c.name} · ${c.country}`,
          });
          m.addListener("click", () =>
            showMobilePopup(m, `${c.name} · ${c.country}`, () =>
              navigate({
                to: "/explore/cities/$id",
                params: { id: c.id },
                search: { placeId: undefined },
              }),
            ),
          );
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
        <div className="container mx-auto px-6 pb-8 pt-16">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
            Mapamundi{tripFilter ? " · viaje" : cityFilter ? " · ciudad" : " público"}
          </h1>
          <p className="mt-3 max-w-2xl text-cream/75">
            <Globe className="inline h-4 w-4" /> {cityPoints.length} ciudades compartidas
            {(tripFilter || cityFilter) && (
              <>
                {" "}
                ·{" "}
                <a href="/explore/map" className="underline">
                  Ver todo
                </a>
              </>
            )}
          </p>
        </div>
      </div>
      <main className="container mx-auto px-6 py-6">
        <div
          className={
            isMapFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"
          }
        >
          <button
            type="button"
            onClick={() => setIsMapFullscreen((value) => !value)}
            aria-label={
              isMapFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"
            }
            title={isMapFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
            className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring sm:right-6 sm:top-6"
          >
            {isMapFullscreen ? (
              <Minimize2 className="h-5 w-5" />
            ) : (
              <Maximize2 className="h-5 w-5" />
            )}
          </button>
          <div
            ref={containerRef}
            className={
              isMapFullscreen
                ? "h-[calc(100dvh-1rem)] min-h-0 w-full overflow-hidden rounded-xl border border-border bg-secondary shadow-soft sm:h-[calc(100dvh-2rem)]"
                : "h-[calc(100vh-320px)] min-h-[500px] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-soft"
            }
          />
        </div>
        {!BROWSER_KEY && (
          <p className="mt-4 text-sm text-destructive">
            Falta la clave del navegador de Google Maps.
          </p>
        )}
      </main>
    </div>
  );
}
