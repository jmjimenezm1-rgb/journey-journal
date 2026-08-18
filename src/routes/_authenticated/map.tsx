import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Globe, MapPin } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { geocodeMissingCities } from "@/lib/geocode.functions";
import { markerIcon, useVisitedCities } from "@/lib/visited-cities";

export const Route = createFileRoute("/_authenticated/map")({
  head: () => ({ meta: [{ title: "Mapamundi · Atlas" }] }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    trip: typeof s.trip === "string" ? s.trip : undefined,
    city: typeof s.city === "string" ? s.city : undefined,
  }),
  component: MapPage,
});

const BROWSER_KEY = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as string | undefined;
const TRACKING_ID = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID as string | undefined;

let mapsLoader: Promise<void> | null = null;
function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if ((window as any).google?.maps) return Promise.resolve();
  if (mapsLoader) return mapsLoader;
  if (!BROWSER_KEY) return Promise.reject(new Error("Falta VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"));
  mapsLoader = new Promise<void>((resolve, reject) => {
    (window as any).__initAtlasMap = () => resolve();
    const s = document.createElement("script");
    const ch = TRACKING_ID ? `&channel=${TRACKING_ID}` : "";
    s.src = `https://maps.googleapis.com/maps/api/js?key=${BROWSER_KEY}&loading=async&callback=__initAtlasMap${ch}`;
    s.async = true;
    s.onerror = () => reject(new Error("Error cargando Google Maps"));
    document.head.appendChild(s);
  });
  return mapsLoader;
}

function MapPage() {
  const { trip: tripFilter, city: cityFilter } = Route.useSearch();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const runBackfill = useServerFn(geocodeMissingCities);

  const { data: tripCityIds } = useQuery({
    queryKey: ["trip-city-ids", tripFilter],
    enabled: !!tripFilter,
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      return (await supabase.from("trip_cities").select("city_id").eq("user_id", user.id).eq("trip_id", tripFilter!)).data?.map((r: any) => r.city_id) ?? [];
    },
  });

  const { data: cities, refetch: refetchCities } = useQuery({
    queryKey: ["cities-map", tripFilter, cityFilter, tripCityIds],
    queryFn: async () => {
        const {data: { user }} = await supabase.auth.getUser();
        if (!user) return [];
      let q = supabase.from("cities").select("id,name,country,lat,lng").eq("user_id", user.id);
      if (cityFilter) q = q.eq("id", cityFilter);
      else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("id", tripCityIds);
      }
      return (await q).data ?? [];
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  useEffect(() => {
    if (!cities) return;
    const missing = cities.filter((c: any) => c.lat == null || c.lng == null);
    if (missing.length === 0) return;
    runBackfill({}).then((r) => {
      if (r?.updated) refetchCities();
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities?.length]);

  const { data: places } = useQuery({
    queryKey: ["places-map", cityFilter, tripFilter, tripCityIds],
    queryFn: async () => {
       const {data: { user }} = await supabase.auth.getUser();
        if (!user) return [];

      let q = supabase.from("places").select("id,name,category,lat,lng,visited,city_id").eq("user_id", user.id);
      if (cityFilter) q = q.eq("city_id", cityFilter);
      else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("city_id", tripCityIds);
      }
      return (await q).data ?? [];
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  const cityPoints = (cities ?? []).filter((c: any) => c.lat != null && c.lng != null);
  const placePoints = (places ?? []).filter((p: any) => p.lat != null && p.lng != null);
  const { data: visited } = useVisitedCities();

  useEffect(() => {
    let cancelled = false;
    let markers: any[] = [];
    loadMaps().then(() => {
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

      const bounds = new g.maps.LatLngBounds();

cityPoints.forEach((c: any) => {
  const pos = {
    lat: Number(c.lat),
    lng: Number(c.lng),
  };

  const m = new g.maps.Marker({
    position: pos,
    map: mapRef.current,
    title: `${c.name} · ${c.country}`,
    icon: markerIcon(!!visited?.has(c.id)),
  });

  m.addListener("click", () =>
    navigate({
      to: "/cities/$id",
      params: { id: c.id },
    })
  );

  markers.push(m);

  bounds.extend(pos);
});

placePoints.forEach((p: any) => {
  const pos = {
    lat: Number(p.lat),
    lng: Number(p.lng),
  };

  const m = new g.maps.Marker({
    position: pos,
    map: mapRef.current,
    title: p.name,
    icon: {
      path: g.maps.SymbolPath.CIRCLE,
      scale: 6,
      fillColor: p.visited ? "#c97a3a" : "#999",
      fillOpacity: 0.9,
      strokeColor: "#fff",
      strokeWeight: 2,
    },
  });

  markers.push(m);

  bounds.extend(pos);
});

if (!bounds.isEmpty()) {
  mapRef.current.fitBounds(bounds, {
    top: 50,
    right: 50,
    bottom: 50,
    left: 50,
  });

  const totalPoints = cityPoints.length + placePoints.length;

  if (totalPoints === 1) {
    g.maps.event.addListenerOnce(
      mapRef.current,
      "bounds_changed",
      () => {
        if (mapRef.current.getZoom() > 15) {
          mapRef.current.setZoom(15);
        }
      }
    );
  }
}

      
    }).catch((e) => console.error(e));
    return () => {
      cancelled = true;
      markers.forEach((m) => m.setMap(null));
    };
  }, [cityPoints.length, placePoints.length, visited]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Tu atlas</p>
        <h1 className="mt-2 font-display text-4xl font-bold">
          Mapamundi{tripFilter ? " · viaje" : cityFilter ? " · ciudad" : ""}
        </h1>
        <p className="mt-2 text-muted-foreground">
          <Globe className="inline h-4 w-4" /> {cityPoints.length} ciudades · {placePoints.length} lugares
          {(tripFilter || cityFilter) && (
            <>
              {" · "}
              <a href="/map" className="text-primary hover:underline">Ver todo</a>
            </>
          )}
        </p>
      </div>
      <div ref={containerRef} className="h-[calc(100vh-260px)] min-h-[500px] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-soft" />
      {!BROWSER_KEY && <p className="text-sm text-destructive">Falta la clave del navegador de Google Maps.</p>}
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-destructive" /> Ciudad visitada</span>
        <span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-blue-600" /> Ciudad no visitada</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full bg-primary" /> Lugar visitado</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full bg-muted-foreground" /> Lugar pendiente</span>
      </div>
    </div>
  );
}
