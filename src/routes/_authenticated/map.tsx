import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Globe, House, Landmark, MapPin, Utensils, Maximize2, Minimize2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { geocodeMissingCities } from "@/lib/geocode.functions";
import { useVisitedCities } from "@/lib/visited-cities";

const MAP_PAGE_SIZE = 1000;

export const Route = createFileRoute("/_authenticated/map")({
  head: () => ({ meta: [{ title: "Mapamundi · Atlas" }] }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    trip: typeof s.trip === "string" ? s.trip : undefined,
    city: typeof s.city === "string" ? s.city : undefined,
  }),
  component: MapPage,
});

type LeafletModule = typeof import("leaflet");
let leafletLoader: Promise<LeafletModule> | null = null;

function loadLeaflet(): Promise<LeafletModule> {
  if (!leafletLoader) {
    leafletLoader = Promise.all([
      import("leaflet"),
      import("leaflet/dist/leaflet.css"),
    ]).then(([mod]) => ((mod as any).default ?? mod) as LeafletModule);
  }
  return leafletLoader;
}

function getSiteLink(item: any): string | undefined {
  const possibleLinks = [
    item?.google_maps_url,
    item?.site_url,
    item?.website_url,
    item?.website,
    item?.url,
    item?.link,
    item?.maps_url,
  ];

  const link = possibleLinks.find(
    (value) => typeof value === "string" && value.trim().length > 0
  );

  return link?.trim();
}

function openSiteLink(item: any) {
  const link = getSiteLink(item);

  if (!link) {
    console.warn("El registro no tiene enlace disponible:", item);
    return;
  }

  window.open(link, "_blank", "noopener,noreferrer");
}

function isTouchMapDevice() {
  return typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
}

function createSvgMarkerIcon(
  L: LeafletModule,
  iconText: string,
  backgroundColor: string
) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 2C10.6 2 3 9.6 3 19c0 12.8 17 27 17 27s17-14.2 17-27C37 9.6 29.4 2 20 2Z" fill="${backgroundColor}" stroke="white" stroke-width="3"/><circle cx="20" cy="19" r="11" fill="white" fill-opacity="0.95"/>${iconText ? `<text x="20" y="24" text-anchor="middle" font-size="15" font-family="Arial, sans-serif">${iconText}</text>` : ""}</svg>`;
  return L.divIcon({
    html: svg,
    className: "",
    iconSize: [40, 48],
    iconAnchor: [20, 46],
    popupAnchor: [0, -42],
  });
}

function HeaderCheckbox({
  checked,
  onChange,
  icon,
  label,
  count,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  icon: ReactNode;
  label: string;
  count: number;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 py-2 text-sm shadow-sm transition hover:bg-secondary">
      <input
        type="checkbox"
        className="h-4 w-4 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="flex items-center gap-1">
        {icon}
        <span>{label}</span>
        <span className="text-muted-foreground">({count})</span>
      </span>
    </label>
  );
}

function MapPage() {
  const { trip: tripFilter, city: cityFilter } = Route.useSearch();
  const navigate = useNavigate();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);

  const runBackfill = useServerFn(geocodeMissingCities);

  const [showPlaces, setShowPlaces] = useState(true);
  const [showRestaurants, setShowRestaurants] = useState(true);
  const [showHotels, setShowHotels] = useState(true);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      mapRef.current?.invalidateSize?.();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isMapFullscreen]);

  const { data: tripCityIds } = useQuery({
    queryKey: ["trip-city-ids", tripFilter],
    enabled: !!tripFilter,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("city_id")
        .eq("trip_id", tripFilter!);

      if (error) {
        console.error("Error recuperando ciudades del viaje:", error);
        return [];
      }

      return data?.map((r: any) => r.city_id) ?? [];
    },
  });

  const { data: cities, refetch: refetchCities } = useQuery({
    queryKey: ["cities-map", tripFilter, cityFilter, tripCityIds],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      let q = supabase
        .from("cities")
        .select("id,name,country,lat,lng")
        .eq("user_id", user.id);

      if (cityFilter) {
        q = q.eq("id", cityFilter);
      } else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("id", tripCityIds);
      }

      const { data, error } = await q;

      if (error) {
        console.error("Error recuperando ciudades para el mapa:", error);
        return [];
      }

      return data ?? [];
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  useEffect(() => {
    if (!cities) return;

    const missing = cities.filter((c: any) => c.lat == null || c.lng == null);

    if (missing.length === 0) return;

    runBackfill({})
      .then((r) => {
        if (r?.updated) refetchCities();
      })
      .catch(() => {});

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities?.length]);

  const { data: places } = useQuery({
    queryKey: ["places-map", cityFilter, tripFilter, tripCityIds],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      let q = supabase.from("places").select("*").eq("user_id", user.id);

      if (cityFilter) {
        q = q.eq("city_id", cityFilter);
      } else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("city_id", tripCityIds);
      }

      const rows: any[] = [];
      for (let from = 0; ; from += MAP_PAGE_SIZE) {
        const { data, error } = await q.range(from, from + MAP_PAGE_SIZE - 1);
        if (error) {
          console.error("Error recuperando places para el mapa:", error);
          return [];
        }
        rows.push(...(data ?? []));
        if ((data ?? []).length < MAP_PAGE_SIZE) break;
      }
      return rows;
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  const { data: restaurants } = useQuery({
    queryKey: ["restaurants-map", cityFilter, tripFilter, tripCityIds],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      let q = supabase.from("restaurants").select("*").eq("user_id", user.id);

      if (cityFilter) {
        q = q.eq("city_id", cityFilter);
      } else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("city_id", tripCityIds);
      }

      const { data, error } = await q;

      if (error) {
        console.error("Error recuperando restaurantes para el mapa:", error);
        return [];
      }

      return data ?? [];
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  const { data: hotels } = useQuery({
    queryKey: ["hotels-map", cityFilter, tripFilter, tripCityIds],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      let q = supabase.from("hotels").select("*").eq("user_id", user.id);

      if (cityFilter) {
        q = q.eq("city_id", cityFilter);
      } else if (tripFilter) {
        if (!tripCityIds || tripCityIds.length === 0) return [];
        q = q.in("city_id", tripCityIds);
      }

      const { data, error } = await q;

      if (error) {
        console.error("Error recuperando hoteles para el mapa:", error);
        return [];
      }

      return data ?? [];
    },
    enabled: !tripFilter || !!tripCityIds,
  });

  const cityPoints = useMemo(
    () =>
      (cities ?? []).filter(
        (c: any) => c.lat != null && c.lng != null
      ),
    [cities]
  );

  const allPlacePoints = useMemo(
    () =>
      (places ?? []).filter(
        (p: any) => p.lat != null && p.lng != null
      ),
    [places]
  );
  const registeredPlaceCount = places?.length ?? 0;

  const allRestaurantPoints = useMemo(
    () =>
      (restaurants ?? []).filter(
        (r: any) => r.lat != null && r.lng != null
      ),
    [restaurants]
  );

  const allHotelPoints = useMemo(
    () =>
      (hotels ?? []).filter(
        (h: any) => h.lat != null && h.lng != null
      ),
    [hotels]
  );

  const placePoints = useMemo(
    () => (showPlaces ? allPlacePoints : []),
    [showPlaces, allPlacePoints]
  );

  const restaurantPoints = useMemo(
    () => (showRestaurants ? allRestaurantPoints : []),
    [showRestaurants, allRestaurantPoints]
  );

  const hotelPoints = useMemo(
    () => (showHotels ? allHotelPoints : []),
    [showHotels, allHotelPoints]
  );

  const { data: visited } = useVisitedCities();

  useEffect(() => {
    let cancelled = false;
    let markers: any[] = [];

    loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current) return;

        const touchDevice = isTouchMapDevice();

        if (!mapRef.current) {
          mapRef.current = L.map(containerRef.current, {
            center: [20, 0],
            zoom: 2,
            worldCopyJump: true,
          });
          L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap contributors",
          }).addTo(mapRef.current);
        }

        const map = mapRef.current;
        const bounds = L.latLngBounds([]);

        const addMarker = (
          lat: number,
          lng: number,
          title: string,
          icon: any,
          action: () => void
        ) => {
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          const marker = L.marker([lat, lng], { icon, title, alt: title }).addTo(map);
          if (touchDevice) {
            const content = document.createElement("button");
            content.type = "button";
            content.textContent = title;
            content.style.cursor = "pointer";
            content.style.fontWeight = "600";
            content.style.padding = "4px 6px";
            content.style.border = "0";
            content.style.background = "transparent";
            content.addEventListener("click", action);
            marker.bindPopup(content);
          } else {
            marker.bindTooltip(title);
            marker.on("click", action);
          }
          markers.push(marker);
          bounds.extend([lat, lng]);
        };

        cityPoints.forEach((c: any) => {
          const title = `${c.name} · ${c.country}`;
          addMarker(
            Number(c.lat),
            Number(c.lng),
            title,
            createSvgMarkerIcon(L, "", visited?.has(c.id) ? "#dc2626" : "#2563eb"),
            () =>
              navigate({
                to: "/cities/$id",
                params: { id: c.id },
                search: { tab: undefined } as any,
              })
          );
        });

        placePoints.forEach((p: any) => {
          addMarker(Number(p.lat), Number(p.lng), p.name,
            createSvgMarkerIcon(L, "🏛", p.visited ? "#c97a3a" : "#6b7280"),
            () => openSiteLink(p));
        });

        restaurantPoints.forEach((r: any) => {
          addMarker(Number(r.lat), Number(r.lng), r.name,
            createSvgMarkerIcon(L, "🍽", "#ef4444"), () => openSiteLink(r));
        });

        hotelPoints.forEach((h: any) => {
          addMarker(Number(h.lat), Number(h.lng), h.name,
            createSvgMarkerIcon(L, "🏠", "#2563eb"), () => openSiteLink(h));
        });

        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
        }
      })
      .catch((e) => console.error(e));

    return () => {
      cancelled = true;
      markers.forEach((marker) => marker.remove());
    };
  }, [
    cityPoints,
    placePoints,
    restaurantPoints,
    hotelPoints,
    visited,
    navigate,
  ]);

  const totalVisiblePoints =
    cityPoints.length +
    placePoints.length +
    restaurantPoints.length +
    hotelPoints.length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
          Tu atlas
        </p>

        <h1 className="mt-2 font-display text-4xl font-bold">
          Mapamundi{tripFilter ? " · viaje" : cityFilter ? " · ciudad" : ""}
        </h1>

        <p className="mt-2 text-muted-foreground">
          <Globe className="inline h-4 w-4" /> {cityPoints.length} ciudades ·{" "}
          {registeredPlaceCount} Sitios · {restaurantPoints.length} restaurantes ·{" "}
          {hotelPoints.length} hoteles · {totalVisiblePoints} puntos visibles
         {(tripFilter || cityFilter) && (
          <>
            {" · "}
            <a href="/_authenticated/map" className="underline">
              Ver todo
            </a>
          </>
        )}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <HeaderCheckbox
            checked={showPlaces}
            onChange={setShowPlaces}
            icon={<Landmark className="h-4 w-4 text-amber-700" />}
            label="Sitios"
            count={registeredPlaceCount}
          />

          <HeaderCheckbox
            checked={showRestaurants}
            onChange={setShowRestaurants}
            icon={<Utensils className="h-4 w-4 text-red-500" />}
            label="Restaurantes"
            count={allRestaurantPoints.length}
          />

          <HeaderCheckbox
            checked={showHotels}
            onChange={setShowHotels}
            icon={<House className="h-4 w-4 text-blue-600" />}
            label="Hoteles"
            count={allHotelPoints.length}
          />
        </div>
      </div>

      <div className={isMapFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative z-0"}>
        <button
          type="button"
          onClick={() => setIsMapFullscreen((value) => !value)}
          aria-label={isMapFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
          title={isMapFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
          className="absolute right-4 top-4 z-[1000] inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring sm:right-6 sm:top-6"
        >
          {isMapFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </button>
        <div ref={containerRef} className={isMapFullscreen ? "h-[calc(100dvh-1rem)] min-h-0 w-full overflow-hidden rounded-xl border border-border bg-secondary shadow-soft sm:h-[calc(100dvh-2rem)]" : "h-[calc(100vh-300px)] min-h-[500px] w-full overflow-hidden rounded-2xl border border-border bg-secondary shadow-soft"} />
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1">
          <MapPin className="h-4 w-4 text-destructive" />
          Ciudad visitada
        </span>

        <span className="flex items-center gap-1">
          <MapPin className="h-4 w-4 text-blue-600" />
          Ciudad no visitada
        </span>

        <span className="flex items-center gap-1">
          <Landmark className="h-4 w-4 text-amber-700" />
          Sitios
        </span>

        <span className="flex items-center gap-1">
          <Utensils className="h-4 w-4 text-red-500" />
          Restaurante
        </span>

        <span className="flex items-center gap-1">
          <House className="h-4 w-4 text-blue-600" />
          Hotel
        </span>
      </div>
    </div>
  );
}
