import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { IconAction } from "@/components/IconAction";
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { CountriesTimeline } from "@/components/countries/CountriesTimeline";
import {
  Table2,
  Map as MapIcon,
  Globe2,
  MapPin,
  Plane,
  LayoutDashboard,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Landmark,
  Maximize2,
  Minimize2,
  Navigation,
  Play,
  Pause,
  CalendarRange,
} from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import { getHeicPreview, isHeicSource } from "@/lib/heic";
import { getPhotoUrl } from "@/lib/photo-url";
import { cityDaysMap, countryDaysMap, daysLived, pct, yearsRange, type ProfileLite } from "@/lib/profile-stats";
import { countryFigure, type CountryFigureSettings } from "@/lib/country-figures";
import { fetchPublicTravelerId } from "@/lib/home-page";
import visitedStamp from "@/assets/visitado.jpg";
import publicPassportTraveler from "@/assets/public-passport-traveler.jpg";

export const Route = createFileRoute("/_authenticated/countries/")({
  head: () => ({
    meta: [
      { title: "Países visitados · Travesías" },
      {
        name: "description",
        content: "Explora tus países, viajes y ciudades en tablas, mapas y una línea de tiempo cronológica.",
      },
      { property: "og:title", content: "Países visitados · Travesías" },
      { property: "og:description", content: "Tablas, mapas y línea de tiempo de los países de tus viajes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { view: CountriesOverviewView } => ({
    view:
      search.view === "table" ||
      search.view === "data" ||
      search.view === "passport" ||
      search.view === "journey" ||
      search.view === "timeline"
        ? search.view
        : "map",
  }),
  ssr: false,
  component: () => <CountriesPage initialView={Route.useSearch().view} />,
});

type CountryRow = {
  country: string;
  trips: number;
  visits: number;
  cities: number;
  essentialPlaces: number;
  years: string;
  livedYears: number;
  km: number;
  days: number;
  topEssentialPlaces: string[];
  topCities: Array<{ name: string; days: number }>;
  firstVisit: string | null;
  lastVisit: string | null;
  lat: number | null;
  lng: number | null;
  status: "visited" | "planned" | "ongoing";
};

const normCountry = (value?: string | null) =>
  (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export type CountriesOverviewView = "table" | "map" | "data" | "passport" | "journey" | "timeline";

function buildCountryRows({
  trips,
  cities,
  essentialPlaces,
  profile,
  publicMode,
  publicTripIds,
  publicTripCities,
}: {
  trips: any[];
  cities: any[];
  essentialPlaces: any[];
  profile: any;
  publicMode: boolean;
  publicTripIds: string[];
  publicTripCities: Array<{ trip_id: string; city_id: string }>;
}): CountryRow[] {
  const map = new Map<
    string,
    {
      trips: number;
      visits: number;
      cities: number;
      years: Set<string>;
      km: number;
      pts: Array<{ lat: number; lng: number }>;
      visited: boolean;
      planned: boolean;
      ongoing: boolean;
      days: number;
      firstVisit: string | null;
      lastVisit: string | null;
    }
  >();
  const get = (c: string) => {
    const key = c.trim();
    if (!map.has(key))
      map.set(key, {
        trips: 0,
        visits: 0,
        cities: 0,
        years: new Set(),
        km: 0,
        pts: [],
        visited: false,
        planned: false,
        ongoing: false,
        days: 0,
        firstVisit: null,
        lastVisit: null,
      });
    return map.get(key)!;
  };
  for (const t of (trips ?? []) as any[]) {
    for (const c of t.countries ?? []) {
      if (!c) continue;
      const e = get(c);
      const visits = Number(t.veces_visitado ?? 0) || 0;
      e.trips += visits;
      e.visits += Math.max(0, visits || (t.status === "finished" ? 1 : 0));
      e.visited ||= visits > 0 || t.status === "finished";
      e.planned ||= t.status === "planned";
      e.ongoing ||= t.status === "ongoing";
      e.km += Number(t.km_avion ?? 0);
      if (t.start_date) e.years.add(String(new Date(t.start_date).getFullYear()));
      if (t.start_date && (!e.firstVisit || t.start_date < e.firstVisit)) e.firstVisit = t.start_date;
      const tripEnd = t.end_date || t.start_date;
      if (tripEnd && (!e.lastVisit || tripEnd > e.lastVisit)) e.lastVisit = tripEnd;
    }
  }
  for (const c of (cities ?? []) as any[]) {
    if (!c.country) continue;
    if (
      publicMode &&
      (publicTripIds.length === 0 ||
        !(publicTripCities ?? []).some((link: any) => link.city_id === c.id))
    )
      continue;
    const e = get(c.country);
    e.cities += 1;
    e.days += Math.max(0, Number(c.dias ?? 0) || 0);
    if (c.lat != null && c.lng != null) e.pts.push({ lat: Number(c.lat), lng: Number(c.lng) });
  }
  const cityCountryMap = new Map(((cities ?? []) as any[]).map((c) => [c.id, c.country]));
  const essentialByCountry = new Map<string, number>();
  const topEssentialByCountry = new Map<string, Array<{ name: string; rating: number }>>();
  for (const place of (essentialPlaces ?? []) as any[]) {
    const country = cityCountryMap.get(place.city_id);
    if (country) {
      essentialByCountry.set(country, (essentialByCountry.get(country) ?? 0) + 1);
      const rating = Number(place.rating ?? 0) || 0;
      const current = topEssentialByCountry.get(country) ?? [];
      current.push({ name: String(place.name ?? ""), rating });
      current.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name, "es"));
      topEssentialByCountry.set(country, current.slice(0, 3));
    }
  }
  const dayMap = countryDaysMap(
    ((cities ?? []) as any[]).map((c) => ({ name: c.name, country: c.country, dias: c.dias })),
    profile ?? undefined,
  );
  const cityDayMap = cityDaysMap(
    ((cities ?? []) as any[]).map((c) => ({ id: c.id, name: c.name, country: c.country, dias: c.dias })),
    profile ?? undefined,
  );
  const topCitiesByCountry = new Map<string, Array<{ name: string; days: number }>>();
  for (const city of (cities ?? []) as any[]) {
    const days = publicMode
      ? Math.max(0, Number(city.dias ?? 0) || 0)
      : Math.max(0, Number(cityDayMap.get(city.id) ?? 0));
    if (!city.country || !city.name || days <= 0) continue;
    const key = normCountry(city.country);
    const current = topCitiesByCountry.get(key) ?? [];
    const existing = current.find((item) => normCountry(item.name) === normCountry(city.name));
    if (existing) existing.days += days;
    else current.push({ name: String(city.name), days });
    current.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, "es"));
    topCitiesByCountry.set(key, current.slice(0, 3));
  }
  return (
    [...map.entries()]
      .map(([country, e]) => ({
        country,
        trips: e.trips,
        visits: e.visits,
        cities: e.cities,
        essentialPlaces: essentialByCountry.get(country) ?? 0,
        topEssentialPlaces: (topEssentialByCountry.get(country) ?? [])
          .map((place) => place.name)
          .filter(Boolean),
        topCities: topCitiesByCountry.get(normCountry(country)) ?? [],
        years: yearsRange(e.years),
        livedYears: (publicMode ? e.days : (dayMap.get(country) ?? 0)) / 365.25,
        km: e.km,
        days: publicMode ? e.days : (dayMap.get(country) ?? 0),
        firstVisit: e.firstVisit,
        lastVisit: e.lastVisit,
        lat: e.pts.length ? e.pts.reduce((s, p) => s + p.lat, 0) / e.pts.length : null,
        lng: e.pts.length ? e.pts.reduce((s, p) => s + p.lng, 0) / e.pts.length : null,
        status: (e.ongoing
          ? "ongoing"
          : e.visited
            ? "visited"
            : "planned") as CountryRow["status"],
      }))
      //.sort((a, b) => a.country.localeCompare(b.country));
      .sort((a, b) => b.trips - a.trips)
  );
}

export function CountriesPage({
  publicMode = false,
  initialView = "map",
  publicProfileId,
}: {
  publicMode?: boolean;
  initialView?: CountriesOverviewView;
  publicProfileId?: string;
}) {
  const [view, setView] = useState<CountriesOverviewView>(initialView);
  useEffect(() => setView(initialView), [initialView]);
  const { data: currentUserId } = useQuery({
    queryKey: ["countries-current-user", publicMode],
    enabled: !publicMode,
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
    staleTime: 5 * 60 * 1000,
  });
  // Viajero del pasaporte público: el de la URL si viene, si no el
  // seleccionado en Admin para la portada (null = todos los viajeros).
  const { data: adminTravelerId } = useQuery({
    queryKey: ["public-traveler-id"],
    queryFn: fetchPublicTravelerId,
    enabled: publicMode && !publicProfileId,
  });
  const effectivePublicProfileId = publicProfileId ?? adminTravelerId ?? undefined;
  const [metrics, setMetrics] = useState<Set<DisplayMetric>>(() => new Set(["visits", "lived"]));
  const [showFlags, setShowFlags] = useState(true);
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const { data: countryDataSettings } = useQuery({
    queryKey: ["country-data-settings"],
    queryFn: async () =>
      (
        await (supabase.from("home_media_settings") as any)
          .select("show_country_figures_web,show_country_figures_mobile,country_figure_icons,hide_country_data")
          .eq("id", true)
          .maybeSingle()
      ).data,
  });
  const showCountryFigures = isMobile
    ? countryDataSettings?.show_country_figures_mobile !== false
    : countryDataSettings?.show_country_figures_web !== false;
  const hideCountryData = countryDataSettings?.hide_country_data === true;
  const countryDataSettingsLoaded = countryDataSettings !== undefined;
  const visibleView = view === "data" && !countryDataSettingsLoaded ? "map" : view;
  useEffect(() => {
    if (hideCountryData && view === "data") setView("map");
  }, [hideCountryData, view]);

  const toggleMetric = (metric: DisplayMetric) => {
    setMetrics((current) => {
      const next = new Set(current);
      if (next.has(metric)) next.delete(metric);
      else next.add(metric);
      return next;
    });
  };

  const { data: trips } = useQuery({
    queryKey: ["countries-trips", publicMode, publicProfileId],
    enabled: publicMode || Boolean(currentUserId),
    //queryFn: async () => (await supabase.from("trips").select("id,name,countries,start_date,veces_visitado,km_avion")).data ?? [],
    queryFn: async () => {
      let query = supabase
        .from("trips")
        .select("id,user_id,name,countries,start_date,end_date,veces_visitado,km_avion,status,cover_url,copied_from_trip_id");
      if (publicMode) query = query.eq("visibility", "public");
      if (!publicMode) {
        if (!currentUserId) return [];
        query = query.eq("user_id", currentUserId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: cities } = useQuery({
    queryKey: ["countries-cities", publicMode, publicProfileId],
    enabled: publicMode || Boolean(currentUserId),
    //queryFn: async () => (await supabase.from("cities").select("id,name,country,lat,lng,dias")).data ?? [],
    queryFn: async () => {
      let query = supabase
        .from("cities")
        .select("id,user_id,name,country,lat,lng,dias,cover_url,copied_from_city_id");
      if (publicMode) query = query.eq("visibility", "public");
      if (!publicMode) {
        if (!currentUserId) return [];
        query = query.eq("user_id", currentUserId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
  const publicTripIds = useMemo(
    () => (publicMode ? ((trips ?? []) as any[]).map((trip) => trip.id) : []),
    [publicMode, trips],
  );
  const { data: publicTripCities } = useQuery({
    queryKey: ["countries-public-trip-cities", publicTripIds],
    enabled: publicMode && publicTripIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("trip_id,city_id")
        .in("trip_id", publicTripIds);
      if (error) throw error;
      return data ?? [];
    },
  });
  const journeyTripIds = useMemo(
    () => (trips ?? []).map((trip: any) => trip.id).filter(Boolean),
    [trips],
  );
  const { data: journeyLinks } = useQuery({
    queryKey: ["countries-journey-links", publicMode, publicProfileId, journeyTripIds],
    enabled: view === "journey" && journeyTripIds.length > 0,
    queryFn: async () =>
      (await supabase
        .from("trip_cities")
        .select("trip_id,city_id,fecha_llegada,position")
        .in("trip_id", journeyTripIds)
        .order("fecha_llegada", { ascending: true, nullsFirst: false })
        .order("position", { ascending: true })).data ?? [],
  });
  const journeyCityIds = useMemo(
    () => [...new Set((journeyLinks ?? []).map((link: any) => link.city_id).filter(Boolean))],
    [journeyLinks],
  );
  const { data: journeyCovers } = useQuery({
    queryKey: ["countries-journey-covers", publicMode, journeyCityIds],
    enabled: view === "journey" && journeyCityIds.length > 0,
    queryFn: async () => {
      let query = supabase
        .from("photos")
        .select("city_id,storage_path,created_at,is_cover")
        .in("city_id", journeyCityIds)
        .eq("is_cover", true)
        .order("created_at", { ascending: false });
      if (publicMode) query = query.eq("visibility", "public");
      const { data, error } = await query;
      if (error) throw error;
      const result: Record<string, string> = {};
      for (const photo of data ?? []) {
        if (photo.city_id && photo.storage_path && !result[photo.city_id]) {
          result[photo.city_id] = photo.storage_path;
        }
      }
      return result;
    },
  });
  const { data: profile } = useQuery({
    queryKey: ["profile-basics", publicMode, effectivePublicProfileId],
    enabled: (!publicMode && Boolean(currentUserId)) || (publicMode && view === "passport" && Boolean(effectivePublicProfileId)),
    queryFn: async () => {
      if ((!publicMode && !currentUserId) || (publicMode && !effectivePublicProfileId)) return null;
      const profileId = publicMode ? effectivePublicProfileId : currentUserId;
      if (!profileId) return null;
      return (
        await supabase
          .from("profiles")
          .select(
            "display_name,birth_date,birth_city,residence_city,residence_country,country,avatar_url,created_at,residence_records",
          )
          .eq("id", profileId)
          .maybeSingle()
      ).data as ProfileLite | null;
    },
  });
  const { data: profileAvatarPhoto } = useQuery({
    queryKey: ["passport-avatar-photo", publicMode, effectivePublicProfileId, (profile as any)?.avatar_url],
    enabled: view === "passport" && Boolean((profile as any)?.avatar_url) && (!publicMode || Boolean(effectivePublicProfileId)),
    queryFn: async () => {
      const avatarUrl = (profile as any)?.avatar_url as string | undefined;
      const ownerId = publicMode ? effectivePublicProfileId : currentUserId;
      if (!ownerId || !avatarUrl) return null;
      for (let from = 0; ; from += 1000) {
        let photosQuery = supabase
          .from("photos")
          .select("storage_path")
          .eq("user_id", ownerId)
          .order("created_at", { ascending: false });
        if (publicMode) photosQuery = photosQuery.eq("visibility", "public");
        const { data, error } = await photosQuery.range(from, from + 999);
        if (error) throw error;
        const match = (data ?? []).find(
          (photo) =>
            supabase.storage.from("travel-photos").getPublicUrl(photo.storage_path).data.publicUrl ===
            avatarUrl,
        );
        if (match) return match.storage_path;
        if ((data ?? []).length < 1000) break;
      }
      return null;
    },
  });
  const { data: essentialPlaces } = useQuery({
    queryKey: ["countries-essential-places", publicMode, publicProfileId],
    enabled: view === "data" || view === "passport",
    queryFn: async () => {
      let query = supabase
        .from("places")
        .select("user_id,city_id,name,rating,relevance")
        .eq("relevance", "imprescindible");
      if (publicMode) query = query.eq("visibility", "public");
      if (!publicMode) {
        if (!currentUserId) return [];
        query = query.eq("user_id", currentUserId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
  const lived = daysLived(profile ?? undefined);

  const rows = useMemo<CountryRow[]>(
    () =>
      buildCountryRows({
        trips: (trips ?? []) as any[],
        cities: (cities ?? []) as any[],
        essentialPlaces: (essentialPlaces ?? []) as any[],
        profile,
        publicMode,
        publicTripIds,
        publicTripCities: (publicTripCities ?? []) as any[],
      }),
    [trips, cities, profile, essentialPlaces, publicMode, publicTripIds, publicTripCities],
  );
  // Pasaporte público coherente con la portada: si Admin ha seleccionado
  // un viajero concreto (o la URL trae profileId), sus datos son solo los
  // de ese viajero; con «todos» se mantiene lo público de todos. El resto
  // de vistas de Países no cambia.
  const passportRows = useMemo<CountryRow[]>(() => {
    if (!publicMode || !effectivePublicProfileId) return rows;
    const ownTrips = ((trips ?? []) as any[]).filter((t) => t.user_id === effectivePublicProfileId);
    const ownTripIds = ownTrips.map((t) => t.id);
    return buildCountryRows({
      trips: ownTrips,
      cities: ((cities ?? []) as any[]).filter((c) => c.user_id === effectivePublicProfileId),
      essentialPlaces: ((essentialPlaces ?? []) as any[]).filter(
        (place) => place.user_id === effectivePublicProfileId,
      ),
      profile,
      publicMode,
      publicTripIds: ownTripIds,
      publicTripCities: ((publicTripCities ?? []) as any[]).filter((link) =>
        ownTripIds.includes(link.trip_id),
      ),
    });
  }, [rows, trips, cities, essentialPlaces, profile, publicMode, effectivePublicProfileId, publicTripCities]);
  const displayRows = visibleView === "passport" ? passportRows : rows;

  const countryRoute = publicMode ? "/explore/countries/$country" : "/countries/$country";
  const openCountry = (country: string, countryTab: "trips" | "cities" | "places") => {
    navigate({
      to: countryRoute as any,
      params: { country } as any,
      search: { countryTab, view: view === "table" ? "table" : "map" } as any,
    });
  };

  return (
    <div className="container mx-auto space-y-6 px-6 pb-4 pt-0">
      <header className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Travesías</p>
          <h1 className="truncate font-display text-3xl font-bold">Países visitados</h1>
          <p className="text-sm text-muted-foreground">
            {displayRows.length} países · {displayRows.reduce((s, r) => s + r.cities, 0)} ciudades ·{" "}
            {displayRows.reduce((s, r) => s + r.trips, 0)} viajes ·{" "}
            {displayRows.reduce((s, r) => s + r.km, 0).toLocaleString()} km en avión
          </p>
        </div>
        <div className="flex w-fit max-w-full shrink-0 flex-wrap rounded-md border border-input p-0.5">
          <IconAction
            icon={Table2}
            label="Vista tabla"
            labelFrom="lg"
            variant="ghost"
            active={visibleView === "table"}
            onClick={() => setView("table")}
            className={visibleView === "table" ? "bg-secondary text-foreground" : ""}
          />
          <IconAction
            icon={MapIcon}
            label="Vista mapa"
            labelFrom="lg"
            variant="ghost"
            active={visibleView === "map"}
            onClick={() => setView("map")}
            className={visibleView === "map" ? "bg-secondary text-foreground" : ""}
          />
          {countryDataSettingsLoaded && !hideCountryData && (
            <IconAction
              icon={LayoutDashboard}
              label="Datos"
              labelFrom="lg"
              variant="ghost"
              active={visibleView === "data"}
              onClick={() => setView("data")}
              className={visibleView === "data" ? "bg-secondary text-foreground" : ""}
            />
          )}
          <IconAction
            icon={BookOpen}
            label="Pasaporte"
            labelFrom="lg"
            variant="ghost"
            active={visibleView === "passport"}
            onClick={() => setView("passport")}
            className={visibleView === "passport" ? "bg-secondary text-foreground" : ""}
          />
          <IconAction
            icon={Navigation}
            label="Mi travesía"
            labelFrom="lg"
            variant="ghost"
            active={visibleView === "journey"}
            onClick={() => setView("journey")}
            className={visibleView === "journey" ? "bg-secondary text-foreground" : ""}
          />
          <IconAction
            icon={CalendarRange}
            label="Línea de tiempo"
            labelFrom="lg"
            variant="ghost"
            active={visibleView === "timeline"}
            onClick={() => setView("timeline")}
            className={visibleView === "timeline" ? "bg-secondary text-foreground" : ""}
          />
        </div>
      </header>

      {visibleView === "passport" ? (
        <PassportView
          rows={passportRows}
          profile={profile as any}
          profileAvatarPhoto={profileAvatarPhoto ?? null}
          countryRoute={countryRoute}
          figureSettings={(countryDataSettings as any)?.country_figure_icons ?? null}
          publicMode={publicMode}
        />
      ) : visibleView === "journey" ? (
        <JourneyView
          cities={(cities ?? []) as JourneyCity[]}
          trips={(trips ?? []) as any[]}
          links={(journeyLinks ?? []) as JourneyLink[]}
          covers={journeyCovers ?? {}}
          publicMode={publicMode}
        />
      ) : visibleView === "timeline" ? (
        <CountriesTimeline
          trips={trips ?? []}
          cities={cities ?? []}
          publicMode={publicMode}
        />
      ) : visibleView !== "table" ? (
        <MetricToggle
          metrics={metrics}
          showFlags={showFlags}
          showLegend={visibleView === "map"}
          onToggleMetric={toggleMetric}
          onToggleFlags={() => setShowFlags((current) => !current)}
        />
      ) : null}

      {displayRows.length === 0 && visibleView !== "timeline" ? (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Globe2 className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">Aún no hay países registrados en tus viajes.</p>
        </div>
      ) : visibleView === "table" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">País</th>
                <th className="p-3">Ir a</th>
                <th className="p-3">Viajes</th>
                <th className="p-3">Ciudades</th>
                <th className="p-3">Años</th>
                <th className="p-3 text-right">Días</th>
                <th className="p-3 text-right">%</th>
                <th className="p-3 text-right">
                  <span className="inline-flex items-center gap-1">
                    <Plane className="h-3.5 w-3.5" /> Km
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.country} className="border-t border-border/60 hover:bg-secondary/40">
                  <td className="p-3 font-medium">
                    <Link
                      to={countryRoute as any}
                      params={{ country: r.country } as any}
                      search={{ countryTab: "trips", view } as any}
                      onClick={(event) => {
                        if (publicMode) {
                          event.preventDefault();
                          openCountry(r.country, "trips");
                        }
                      }}
                      className="inline-flex items-center gap-2 hover:text-primary"
                    >
                      {flagUrl(r.country) ? (
                        <img
                          src={flagUrl(r.country)!}
                          alt={`Bandera de ${r.country}`}
                          className="h-4 w-6 rounded-sm object-cover shadow-sm"
                        />
                      ) : (
                        <span className="h-4 w-6 rounded-sm bg-secondary" aria-hidden="true" />
                      )}
                      <span>{r.country}</span>
                    </Link>
                  </td>
                  <td className="p-3">
                    <div className="inline-flex gap-2">
                      <Link
                        to={countryRoute as any}
                        params={{ country: r.country } as any}
                        search={{ countryTab: "trips", view } as any}
                        onClick={(event) => {
                          if (publicMode) {
                            event.preventDefault();
                            openCountry(r.country, "trips");
                          }
                        }}
                        title="Viajes"
                        aria-label="Viajes"
                        className="rounded-md p-1.5 text-primary hover:bg-secondary"
                      >
                        <Plane className="h-4 w-4" />
                      </Link>
                      <Link
                        to={countryRoute as any}
                        params={{ country: r.country } as any}
                        search={{ countryTab: "cities", view } as any}
                        onClick={(event) => {
                          if (publicMode) {
                            event.preventDefault();
                            openCountry(r.country, "cities");
                          }
                        }}
                        title="Ciudades"
                        aria-label="Ciudades"
                        className="rounded-md p-1.5 text-primary hover:bg-secondary"
                      >
                        <MapPin className="h-4 w-4" />
                      </Link>
                      <Link
                        to={countryRoute as any}
                        params={{ country: r.country } as any}
                        search={{ countryTab: "places", view } as any}
                        onClick={(event) => {
                          if (publicMode) {
                            event.preventDefault();
                            openCountry(r.country, "places");
                          }
                        }}
                        title="Lugares"
                        aria-label="Lugares"
                        className="rounded-md p-1.5 text-primary hover:bg-secondary"
                      >
                        <Landmark className="h-4 w-4" />
                      </Link>
                    </div>
                  </td>
                  <td className="p-3">{r.trips}</td>
                  <td className="p-3">{r.cities}</td>
                  <td className="p-3 text-muted-foreground">{r.years || "—"}</td>
                  <td className="p-3 text-right tabular-nums">
                    {r.days ? r.days.toLocaleString() : "—"}
                  </td>
                  <td className="p-3 text-right tabular-nums text-muted-foreground">
                    {r.days ? pct(r.days, lived) : "—"}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {r.km ? r.km.toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : visibleView === "map" ? (
        <CountriesMap rows={rows} metrics={metrics} showFlags={showFlags} view={visibleView} publicMode={publicMode} />
      ) : visibleView === "data" ? (
        <CountriesData
          rows={rows}
          metrics={metrics}
          showFlags={showFlags}
          showFigures={showCountryFigures}
          publicMode={publicMode}
          figureSettings={(countryDataSettings as any)?.country_figure_icons ?? null}
        />
      ) : null}
    </div>
  );
}

type JourneyCity = {
  id: string;
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
};

type JourneyLink = {
  trip_id: string;
  city_id: string;
  fecha_llegada?: string | null;
  position?: number | null;
};

function JourneyView({
  cities,
  trips,
  links,
  covers,
  publicMode,
}: {
  cities: JourneyCity[];
  trips: any[];
  links: JourneyLink[];
  covers: Record<string, string>;
  publicMode: boolean;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const cityById = useMemo(() => new Map(cities.map((city) => [city.id, city])), [cities]);
  const tripById = useMemo(() => new Map(trips.map((trip) => [trip.id, trip])), [trips]);
  const sequence = useMemo(() => {
    const seen = new Set<string>();
    return [...links]
      .sort((a, b) => {
        const ad = a.fecha_llegada || tripById.get(a.trip_id)?.start_date || "9999-12-31";
        const bd = b.fecha_llegada || tripById.get(b.trip_id)?.start_date || "9999-12-31";
        return String(ad).localeCompare(String(bd)) || (a.position ?? 0) - (b.position ?? 0);
      })
      .filter((link) => {
        if (!cityById.has(link.city_id) || seen.has(link.city_id)) return false;
        seen.add(link.city_id);
        return true;
      })
      .map((link) => cityById.get(link.city_id)!)
      .filter((city) => city.lat != null && city.lng != null);
  }, [links, cityById, tripById]);
  const visitDateByCityId = useMemo(() => {
    const result = new Map<string, string>();
    [...links]
      .sort((a, b) => {
        const ad = a.fecha_llegada || tripById.get(a.trip_id)?.start_date || "9999-12-31";
        const bd = b.fecha_llegada || tripById.get(b.trip_id)?.start_date || "9999-12-31";
        return String(ad).localeCompare(String(bd));
      })
      .forEach((link) => {
        if (!result.has(link.city_id)) {
          const date = link.fecha_llegada || tripById.get(link.trip_id)?.start_date;
          if (date) result.set(link.city_id, String(date));
        }
      });
    return result;
  }, [links, tripById]);

  useEffect(() => {
    if (!playing || sequence.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % sequence.length);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [playing, sequence.length]);

  useEffect(() => {
    if (index >= sequence.length && sequence.length) setIndex(sequence.length - 1);
  }, [index, sequence.length]);

  useEffect(() => {
    const nextCity = sequence[index + 1];
    const nextStoragePath = nextCity ? covers[nextCity.id] : null;
    if (!nextStoragePath) return;
    let cancelled = false;
    void getPhotoUrl(nextStoragePath)
      .then((url) => {
        if (cancelled) return;
        if (isHeicSource(nextStoragePath) || isHeicSource(url)) {
          return getHeicPreview(url, nextStoragePath);
        }
        const image = new Image();
        image.src = url;
        return undefined;
      })
      .catch((error) => {
        if (!cancelled) console.warn("No se pudo precargar la portada siguiente", error);
      });
    return () => {
      cancelled = true;
    };
  }, [covers, index, sequence]);

  useEffect(() => {
    if (!mapRef.current || !sequence.length || !hasMapsKey) return;
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !mapRef.current) return;
        const g = (window as any).google;
        const current = sequence[index];
        const map = new g.maps.Map(mapRef.current, {
          center: { lat: Number(current.lat), lng: Number(current.lng) },
          zoom: 3,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });
        const pathStart = showAllRoutes ? 0 : Math.max(0, index - 4);
        const path = sequence.slice(pathStart, index + 1).map((city) => ({ lat: Number(city.lat), lng: Number(city.lng) }));
        if (path.length > 1) {
          new g.maps.Polyline({ path, map, geodesic: true, strokeColor: "#8b5e3c", strokeOpacity: 0.8, strokeWeight: 2, icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 3 }, offset: "0", repeat: "12px" }] });
        }
        const position = { lat: Number(current.lat), lng: Number(current.lng) };
        new g.maps.Marker({ map, position, title: `${current.name}, ${current.country ?? ""}` });
      })
      .catch(() => setError("No se pudo cargar el mapa."));
    return () => { cancelled = true; };
  }, [sequence, index, covers, showAllRoutes]);

  if (!sequence.length) return <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">No hay ciudades con fecha y ubicación para mostrar la travesía.</div>;
  const current = sequence[index];
  const currentVisitDate = visitDateByCityId.get(current.id);
  const currentVisitLabel = currentVisitDate
    ? new Date(`${currentVisitDate.slice(0, 10)}T00:00:00`).toLocaleDateString("es-ES", {
        month: "long",
        year: "numeric",
      })
    : null;
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-3">
        <div><p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Mi travesía</p><h2 className="font-display text-xl font-semibold">{current.name}{current.country ? ` · ${current.country}` : ""}</h2>{currentVisitLabel && <p className="text-sm capitalize text-muted-foreground">{currentVisitLabel}</p>}</div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={showAllRoutes} onChange={(event) => setShowAllRoutes(event.target.checked)} />
            Mostrar toda la ruta
          </label>
          <button type="button" onClick={() => setPlaying((value) => !value)} className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm hover:bg-secondary"><>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</> {playing ? "Pausar" : "Mi travesía"}</button>
        </div>
      </div>
      <div className="relative h-[55vh] min-h-[360px]">
        <div ref={mapRef} className="h-full w-full" />
        {!hasMapsKey && <div className="absolute inset-0 grid place-items-center bg-secondary/80 text-sm text-muted-foreground">Falta la clave de Google Maps.</div>}
        {error && <div className="absolute left-3 top-3 rounded-md bg-destructive px-3 py-2 text-sm text-destructive-foreground">{error}</div>}
        {covers[current.id] && (
          <button
            type="button"
            aria-label={`Ampliar portada de ${current.name}`}
            onClick={() => setMediaOpen(true)}
            className="absolute right-4 top-4 z-10 h-[156px] w-[220px] translate-x-0 translate-y-0 overflow-hidden rounded-lg border-4 border-white bg-white p-1 shadow-xl transition hover:scale-105 md:right-6 md:top-6"
          >
            <HeicImage
              storagePath={covers[current.id]}
              alt={`Portada de ${current.name}`}
              className="h-full w-full object-cover"
              loading="eager"
            />
          </button>
        )}
        <button type="button" aria-label="Ciudad anterior" disabled={sequence.length < 2} onClick={() => { setPlaying(false); setIndex((value) => (value - 1 + sequence.length) % sequence.length); }} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-background/90 p-3 shadow-lg hover:bg-background"><ChevronLeft className="h-5 w-5" /></button>
        <button type="button" aria-label="Ciudad siguiente" disabled={sequence.length < 2} onClick={() => { setPlaying(false); setIndex((value) => (value + 1) % sequence.length); }} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-background/90 p-3 shadow-lg hover:bg-background"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <p className="p-3 text-center text-xs text-muted-foreground">{index + 1} de {sequence.length} ciudades · ordenadas de la más antigua a la más reciente</p>
      <MediaViewerDialog
        items={covers[current.id] ? [{ id: current.id, kind: "photo", storage_path: covers[current.id], caption: current.name }] : []}
        selectedId={current.id}
        open={mediaOpen}
        onOpenChange={setMediaOpen}
      />
    </section>
  );
}

function LegacyCountriesMap({ rows }: { rows: CountryRow[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasMapsKey) {
      setError("Falta la clave de Google Maps.");
      return;
    }
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const map = new g.maps.Map(ref.current, {
          zoom: 2,
          center: { lat: 20, lng: 0 },
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        const bounds = new g.maps.LatLngBounds();
        rows
          .filter((r) => r.lat != null && r.lng != null)
          .forEach((r) => {
            const pos = { lat: r.lat!, lng: r.lng! };
            const circle = new g.maps.Circle({
              map,
              center: pos,
              radius: 120000 + Math.min(r.cities, 12) * 40000,
              fillColor: "#c2410c",
              fillOpacity: 0.35,
              strokeColor: "#c2410c",
              strokeOpacity: 0.8,
              strokeWeight: 1,
              clickable: true,
            });
            const marker = new g.maps.Marker({
              map,
              position: pos,
              title: `${r.country} · ${r.cities} ciudades`,
            });
            const go = () =>
              navigate({
                to: "/countries/$country",
                params: { country: r.country },
                search: { countryTab: "trips" } as any,
              });
            circle.addListener("click", go);
            marker.addListener("click", go);
            bounds.extend(pos);
          });
        if (!bounds.isEmpty()) map.fitBounds(bounds);
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [rows, navigate]);

  if (error)
    return (
      <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        {error}
      </div>
    );
  return (
    <div ref={ref} className="h-[70vh] w-full overflow-hidden rounded-2xl border border-border" />
  );
}

type DisplayMetric = "visits" | "lived";

function MetricToggle({
  metrics,
  showFlags,
  showLegend,
  onToggleMetric,
  onToggleFlags,
}: {
  metrics: Set<DisplayMetric>;
  showFlags: boolean;
  showLegend: boolean;
  onToggleMetric: (value: DisplayMetric) => void;
  onToggleFlags: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 text-sm">
      <span className="font-medium">Medir por:</span>
      <label className="inline-flex items-center gap-2">
        <input
          type="checkbox"
          checked={metrics.has("visits")}
          onChange={() => onToggleMetric("visits")}
        />
        Veces visitado
      </label>
      <label className="inline-flex items-center gap-2">
        <input
          type="checkbox"
          checked={metrics.has("lived")}
          onChange={() => onToggleMetric("lived")}
        />
        Años/días vivido
      </label>
      <label className="inline-flex items-center gap-2">
        <input type="checkbox" checked={showFlags} onChange={onToggleFlags} />
        Mostrar banderas
      </label>
      {showLegend && (
        <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          <span>
            <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
            Visitados
          </span>
          <span>
            <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-blue-600" />
            Planificados
          </span>
          <span>
            <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-green-600" />
            En curso
          </span>
        </div>
      )}
    </div>
  );
}

const COUNTRY_CODES: Record<string, string> = {
  alemania: "de",
  argentina: "ar",
  australia: "au",
  austria: "at",
  belgica: "be",
  brasil: "br",
  canada: "ca",
  chile: "cl",
  china: "cn",
  colombia: "co",
  croacia: "hr",
  cuba: "cu",
  dinamarca: "dk",
  egipto: "eg",
  espana: "es",
  estadosunidos: "us",
  francia: "fr",
  grecia: "gr",
  hungria: "hu",
  india: "in",
  irlanda: "ie",
  islandia: "is",
  italia: "it",
  japon: "jp",
  mexico: "mx",
  noruega: "no",
  paisesbajos: "nl",
  peru: "pe",
  polonia: "pl",
  portugal: "pt",
  reinounido: "gb",
  republicacheca: "cz",
  rumania: "ro",
  rusia: "ru",
  suecia: "se",
  suiza: "ch",
  tailandia: "th",
  turquia: "tr",
  ucrania: "ua",
  uruguay: "uy",
  vietnam: "vn",
  coreadelsur: "kr",
  sudafrica: "za",
  nuevazelanda: "nz",
  filipinas: "ph",
  indonesia: "id",
  malasia: "my",
  singapur: "sg",
  israel: "il",
  jordania: "jo",
  marruecos: "ma",
  emiratosarabesunidos: "ae",
  costarica: "cr",
  guatemala: "gt",
  nicaragua: "ni",
  panama: "pa",
  republicadominicana: "do",
};

const GEOJSON_URL =
  "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

function geoCountryKey(value?: string | null) {
  const key = normCountry(value).replace(/\s+/g, "");
  const aliases: Record<string, string> = {
    alemania: "germany",
    brasil: "brazil",
    belgica: "belgium",
    canada: "canada",
    croacia: "croatia",
    egipto: "egypt",
    espana: "spain",
    estadosunidos: "unitedstatesofamerica",
    francia: "france",
    grecia: "greece",
    hungria: "hungary",
    india: "india",
    irlanda: "ireland",
    islandia: "iceland",
    italia: "italy",
    japon: "japan",
    mexico: "mexico",
    noruega: "norway",
    paisesbajos: "netherlands",
    peru: "peru",
    polonia: "poland",
    portugal: "portugal",
    reinounido: "unitedkingdom",
    republicacheca: "czechia",
    rumania: "romania",
    rusia: "russia",
    suecia: "sweden",
    suiza: "switzerland",
    tailandia: "thailand",
    turquia: "turkey",
    ucrania: "ukraine",
    coreadelsur: "southkorea",
    sudafrica: "southafrica",
    guatemala: "guatemala",
    nicaragua: "nicaragua",
    costarica: "costarica",
    panama: "panama",
    republicadominicana: "dominicanrepublic",
    filipinas: "philippines",
  };
  return aliases[key] ?? key;
}

function metricValue(row: CountryRow, metric: DisplayMetric) {
  return metric === "visits" ? row.visits : row.livedYears;
}

function metricLabel(metric: DisplayMetric) {
  return metric === "visits" ? "visitas" : "años vivido";
}

function livedValue(row: CountryRow) {
  return row.livedYears < 1
    ? { label: "días vividos", value: `${Math.round(row.days)} días` }
    : { label: "años vividos", value: `${Math.round(row.livedYears)} años` };
}

function flagUrl(country: string) {
  const code = countryCode(country);
  return code ? `https://flagcdn.com/w160/${code}.png` : null;
}

function countryCode(country: string) {
  return COUNTRY_CODES[normCountry(country).replace(/\s+/g, "")] ?? "";
}

function statusColor(status: CountryRow["status"]) {
  if (status === "ongoing") return "#16a34a";
  if (status === "planned") return "#2563eb";
  return "#dc2626";
}

function metricText(row: CountryRow, metrics: Set<DisplayMetric>) {
  const values: string[] = [];
  if (metrics.has("visits")) values.push(`${Math.round(row.visits)}v`);
  if (metrics.has("lived"))
    values.push(row.livedYears < 1 ? `${Math.round(row.days)}d` : `${Math.round(row.livedYears)}a`);
  return values.join(" / ");
}

function metricSize(row: CountryRow, metrics: Set<DisplayMetric>) {
  return Math.max(0, ...[...metrics].map((metric) => metricValue(row, metric)));
}

function createCountryFlagOverlays(
  g: any,
  map: any,
  rows: CountryRow[],
  metrics: Set<DisplayMetric>,
  onClick: (row: CountryRow) => void,
) {
  const OverlayView = g.maps.OverlayView;
  const labelHeight = 30;
  const collisionGap = 6;

  // Prioritize the open side of each landmass, then fan out in rings if crowded.
  // The continental centers are stable across users and zoom levels; unlike a
  // centroid of visited countries, a solitary country still points outwards.
  function continentCenter(lat: number, lng: number) {
    if (lng < -30) {
      if (lat < 9) return { lat: -16, lng: -60 }; // South America
      return { lat: 44, lng: -101 }; // North/Central America
    }
    if (lng > 110 && lat < -10) return { lat: -25, lng: 134 }; // Oceania
    if (lng < 35 && lat < 36) return { lat: 2, lng: 20 }; // Africa
    if (lng < 40 && lat >= 36) return { lat: 52, lng: 14 }; // Europe
    return { lat: 35, lng: 90 }; // Asia
  }

  function candidateOffsets(
    point: { x: number; y: number },
    center: { x: number; y: number },
    width: number,
  ) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const angle = Math.atan2(dy, dx);
    const base = Math.max(38, width / 2 + 12);
    const candidates: Array<{ x: number; y: number; preference: number }> = [];
    for (const ring of [0, 1, 2, 3, 4, 5, 6, 7]) {
      for (const [turn, bias] of [
        [0, 0],
        [-0.55, 8],
        [0.55, 8],
        [-1.1, 18],
        [1.1, 18],
        [-1.6, 30],
        [1.6, 30],
      ] as const) {
        const radius = base + ring * 38;
        candidates.push({
          x: Math.round(Math.cos(angle + turn) * radius),
          y: Math.round(Math.sin(angle + turn) * radius),
          preference: bias + ring * 12,
        });
      }
    }
    // Last resort: use the inward side rather than pile labels on top of one another.
    for (const turn of [-2.2, 2.2, Math.PI]) {
      for (const ring of [0, 1, 2, 3, 4, 5]) {
        const radius = base + ring * 38;
        candidates.push({
          x: Math.round(Math.cos(angle + turn) * radius),
          y: Math.round(Math.sin(angle + turn) * radius),
          preference: 55 + ring * 12,
        });
      }
    }
    return candidates;
  }

  type FlagElement = {
    row: CountryRow;
    button: HTMLButtonElement;
    label: HTMLSpanElement;
    leader: HTMLSpanElement;
    width: number;
  };

  class CountryFlagsOverlay extends OverlayView {
    private elements: FlagElement[] = [];

    onAdd() {
      const pane = this.getPanes().overlayMouseTarget;
      this.elements = rows.map((row) => {
        const button = document.createElement("button");
        button.type = "button";
        button.title = `${row.country}${metricText(row, metrics) ? ` · ${metricText(row, metrics)}` : ""}`;
        button.setAttribute("aria-label", button.title);
        button.style.position = "absolute";
        button.style.width = "1px";
        button.style.height = "1px";
        button.style.padding = "0";
        button.style.border = "0";
        button.style.background = "transparent";
        button.style.color = "var(--foreground)";
        button.style.cursor = "pointer";

        const leader = document.createElement("span");
        leader.style.position = "absolute";
        leader.style.left = "0";
        leader.style.top = "0";
        leader.style.height = "1px";
        leader.style.background = "color-mix(in oklch, var(--foreground) 58%, transparent)";
        leader.style.transformOrigin = "0 50%";
        leader.style.pointerEvents = "auto";

        const anchor = document.createElement("span");
        anchor.style.position = "absolute";
        anchor.style.left = "-3px";
        anchor.style.top = "-3px";
        anchor.style.width = "7px";
        anchor.style.height = "7px";
        anchor.style.border = "1px solid var(--card)";
        anchor.style.borderRadius = "999px";
        anchor.style.background = statusColor(row.status);
        anchor.style.boxShadow =
          "0 1px 3px color-mix(in oklch, var(--foreground) 28%, transparent)";

        const label = document.createElement("span");
        label.style.position = "absolute";
        label.style.display = "flex";
        label.style.alignItems = "center";
        label.style.gap = "3px";
        label.style.width = "max-content";
        label.style.minWidth = "76px";
        label.style.height = `${labelHeight}px`;
        label.style.padding = "3px";
        label.style.border = "1px solid color-mix(in oklch, var(--foreground) 24%, transparent)";
        label.style.borderRadius = "5px";
        label.style.background = "color-mix(in oklch, var(--card) 92%, transparent)";
        label.style.boxShadow = "0 2px 6px color-mix(in oklch, var(--foreground) 18%, transparent)";
        label.style.backdropFilter = "blur(3px)";
        label.style.transition = "box-shadow 150ms ease, transform 150ms ease";

        const image = flagUrl(row.country);
        if (image) {
          const flag = document.createElement("img");
          flag.src = image;
          flag.alt = "";
          flag.style.display = "block";
          flag.style.width = "22px";
          flag.style.height = "15px";
          flag.style.flex = "0 0 auto";
          flag.style.borderRadius = "2px";
          flag.style.objectFit = "cover";
          label.appendChild(flag);
        }

        const value = document.createElement("span");
        value.textContent = metricText(row, metrics) || "•";
        value.style.minWidth = "13px";
        value.style.color = "var(--foreground)";
        value.style.font = "700 10px/1 var(--font-sans)";
        value.style.textAlign = "center";
        value.style.whiteSpace = "nowrap";
        label.appendChild(value);

        button.addEventListener("mouseenter", () => {
          label.style.boxShadow =
            "0 3px 10px color-mix(in oklch, var(--foreground) 28%, transparent)";
        });
        button.addEventListener("mouseleave", () => {
          label.style.boxShadow =
            "0 2px 6px color-mix(in oklch, var(--foreground) 18%, transparent)";
        });
        button.addEventListener("click", () => onClick(row));
        button.append(leader, anchor, label);
        pane.appendChild(button);
        return {
          row,
          button,
          label,
          leader,
          width: Math.ceil(label.getBoundingClientRect().width),
        };
      });
    }

    draw() {
      const projection = this.getProjection();
      if (!projection) return;
      const placed: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      const viewport = map.getDiv().getBoundingClientRect();

      const projected = this.elements.flatMap((item) => {
        const point = projection.fromLatLngToDivPixel(
          new g.maps.LatLng(item.row.lat, item.row.lng),
        );
        return point ? [{ item, point }] : [];
      });

      projected.sort((a, b) => a.point.x - b.point.x || a.point.y - b.point.y);
      projected.forEach(({ item, point }) => {
        const width = item.width;
        const continent = continentCenter(item.row.lat ?? 0, item.row.lng ?? 0);
        const center = projection.fromLatLngToDivPixel(
          new g.maps.LatLng(continent.lat, continent.lng),
        );
        const containerPoint = projection.fromLatLngToContainerPixel(
          new g.maps.LatLng(item.row.lat, item.row.lng),
        );
        const candidates = candidateOffsets(point, center ?? { x: point.x, y: point.y - 1 }, width);
        const boxFor = (offset: { x: number; y: number }) => ({
          left: point.x + offset.x - width / 2 - collisionGap,
          right: point.x + offset.x + width / 2 + collisionGap,
          top: point.y + offset.y - labelHeight / 2 - collisionGap,
          bottom: point.y + offset.y + labelHeight / 2 + collisionGap,
        });
        const inView = (offset: { x: number; y: number }) => {
          if (!containerPoint) return true;
          return (
            containerPoint.x + offset.x - width / 2 >= 2 &&
            containerPoint.x + offset.x + width / 2 <= viewport.width - 2 &&
            containerPoint.y + offset.y - labelHeight / 2 >= 2 &&
            containerPoint.y + offset.y + labelHeight / 2 <= viewport.height - 2
          );
        };
        const offset =
          candidates
            .filter(
              (candidate) =>
                !placed.some((other) => {
                  const box = boxFor(candidate);
                  return (
                    box.left < other.right &&
                    box.right > other.left &&
                    box.top < other.bottom &&
                    box.bottom > other.top
                  );
                }),
            )
            .sort(
              (a, b) =>
                Number(!inView(a)) * 1000 +
                a.preference -
                (Number(!inView(b)) * 1000 + b.preference),
            )[0] ?? candidates[0];
        placed.push({
          left: point.x + offset.x - width / 2 - collisionGap,
          right: point.x + offset.x + width / 2 + collisionGap,
          top: point.y + offset.y - labelHeight / 2 - collisionGap,
          bottom: point.y + offset.y + labelHeight / 2 + collisionGap,
        });

        const distance = Math.hypot(offset.x, offset.y);
        const angle = (Math.atan2(offset.y, offset.x) * 180) / Math.PI;
        const edgeDistance = Math.min(
          width / 2 / Math.max(Math.abs(offset.x / distance), 0.001),
          labelHeight / 2 / Math.max(Math.abs(offset.y / distance), 0.001),
        );
        item.button.style.left = `${point.x}px`;
        item.button.style.top = `${point.y}px`;
        item.label.style.transform = `translate(${offset.x - width / 2}px, ${offset.y - labelHeight / 2}px)`;
        item.leader.style.width = `${Math.max(0, distance - edgeDistance - 3)}px`;
        item.leader.style.transform = `rotate(${angle}deg)`;
      });
    }

    onRemove() {
      this.elements.forEach(({ button }) => button.remove());
      this.elements = [];
    }
  }
  const overlay = new CountryFlagsOverlay();
  overlay.setMap(map);
  return overlay;
}

function flagMarkerIcon(g: any, country: string, value: number, metric: DisplayMetric) {
  const image = flagUrl(country);
  const text = metric === "visits" ? String(Math.round(value)) : value.toFixed(1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><path d="M15 8v56" stroke="#334155" stroke-width="3"/><path d="M15 9h40v25H15z" fill="#fff" stroke="#334155" stroke-width="2"/>${image ? `<image href="${image}" x="16" y="10" width="38" height="23" preserveAspectRatio="xMidYMid slice"/>` : ""}<circle cx="55" cy="53" r="13" fill="#fff" stroke="#334155" stroke-width="2"/><text x="55" y="57" text-anchor="middle" font-size="12" font-family="Arial" font-weight="700" fill="#0f172a">${text}</text></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new g.maps.Size(72, 72),
    anchor: new g.maps.Point(15, 64),
  };
}

function CountriesMap({
  rows,
  metrics,
  showFlags,
  view,
  publicMode,
}: {
  rows: CountryRow[];
  metrics: Set<DisplayMetric>;
  showFlags: boolean;
  view: "table" | "map" | "data" | "passport";
  publicMode: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const metric: DisplayMetric = metrics.has("visits") ? "visits" : "lived";

  useEffect(() => {
    if (!hasMapsKey) {
      setError("Falta la clave de Google Maps.");
      return;
    }
    let cancelled = false;
    let flagsOverlay: any = null;
    loadMaps()
      .then(async () => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const map = new g.maps.Map(ref.current, {
          zoom: 2,
          center: { lat: 20, lng: 0 },
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;
        const byCountry = new Map(rows.map((row) => [geoCountryKey(row.country), row]));
        const response = await fetch(GEOJSON_URL);
        if (!response.ok) throw new Error("No se pudo cargar el mapa geográfico de países.");
        const geojson = await response.json();
        map.data.addGeoJson(geojson);
        map.data.setStyle((feature: any) => {
          const key = geoCountryKey(
            feature.getProperty("ADMIN") ||
              feature.getProperty("NAME") ||
              feature.getProperty("name"),
          );
          const row = byCountry.get(key);
          const color = row ? statusColor(row.status) : "#94a3b8";
          return {
            fillColor: color,
            fillOpacity: row ? 0.52 : 0.04,
            strokeColor: row ? color : "#94a3b8",
            strokeOpacity: row ? 0.9 : 0.25,
            strokeWeight: row ? 1.2 : 0.5,
          };
        });
        map.data.addListener("click", (event: any) => {
          const key = geoCountryKey(
            event.feature.getProperty("ADMIN") ||
              event.feature.getProperty("NAME") ||
              event.feature.getProperty("name"),
          );
          const row = byCountry.get(key);
          if (row && publicMode) {
            window.location.assign(
              `/explore/countries/${encodeURIComponent(row.country)}?countryTab=trips&view=${view}`,
            );
          } else if (row)
            navigate({
              to: (publicMode ? "/explore/countries/$country" : "/countries/$country") as any,
              params: { country: row.country } as any,
              search: { countryTab: "trips", view } as any,
            });
        });
        if (showFlags) {
          const flagRows = rows.filter(
            (row) =>
              row.lat != null &&
              row.lng != null &&
              (row.status === "visited" || row.status === "ongoing"),
          );
          flagsOverlay = createCountryFlagOverlays(g, map, flagRows, metrics, (row) =>
            publicMode
              ? window.location.assign(
                  `/explore/countries/${encodeURIComponent(row.country)}?countryTab=trips&view=${view}`,
                )
              : navigate({
                  to: (publicMode ? "/explore/countries/$country" : "/countries/$country") as any,
                  params: { country: row.country } as any,
                  search: { countryTab: "trips", view } as any,
                }),
          );
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      flagsOverlay?.setMap(null);
    };
  }, [rows, navigate, metrics, showFlags, publicMode, view]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (isFullscreen && mapRef.current && (window as any).google?.maps?.event) {
        (window as any).google.maps.event.trigger(mapRef.current, "resize");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFullscreen]);

  if (error)
    return (
      <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        {error}
      </div>
    );
  return (
    <div>
      <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
        <button
          type="button"
          onClick={() => setIsFullscreen((value) => !value)}
          aria-label={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
          title={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
          className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </button>
        <div
          ref={ref}
          className={
            isFullscreen
              ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border sm:h-[calc(100dvh-2rem)]"
              : "h-[70vh] w-full overflow-hidden rounded-2xl border border-border"
          }
        />
      </div>
    </div>
  );
}

function CountriesData({
  rows,
  metrics,
  showFlags,
  showFigures,
  figureSettings,
  publicMode,
}: {
  rows: CountryRow[];
  metrics: Set<DisplayMetric>;
  showFlags: boolean;
  showFigures: boolean;
  figureSettings: CountryFigureSettings | null;
  publicMode: boolean;
}) {
  const max = Math.max(...rows.map((row) => metricSize(row, metrics)), 1);
  return (
    <div className="flex min-h-[65vh] flex-wrap items-center justify-center gap-5 rounded-2xl bg-secondary/20 p-6">
      {[...rows]
        .sort((a, b) => metricSize(b, metrics) - metricSize(a, metrics))
        .map((row, index) => {
          const size = 145 + Math.round((metricSize(row, metrics) / max) * 115);
          const image = flagUrl(row.country);
          const figure = countryFigure(row.country, figureSettings);
          return (
            <div
              key={row.country}
              className="relative shrink-0"
              style={{ width: size, height: size }}
            >
              {showFigures && figure ? (
                <span
                  className="pointer-events-none absolute -right-5 top-1/2 z-20 -translate-y-1/2 text-5xl drop-shadow-md sm:text-6xl"
                  role="img"
                  aria-label={`Figura representativa de ${row.country}`}
                >
                  {figure}
                </span>
              ) : null}
              <Link
                to={(publicMode ? "/explore/countries/$country" : "/countries/$country") as any}
                params={{ country: row.country } as any}
                search={{ countryTab: "trips", view: "table" } as any}
                className="group relative flex h-full w-full flex-col justify-between overflow-hidden rounded-3xl border border-white/70 p-5 text-center shadow-lg transition hover:-translate-y-1 hover:shadow-xl"
                style={{ transform: `rotate(${index % 2 === 0 ? -1.2 : 1.2}deg)` }}
              >
                {showFlags && image ? (
                  <img
                    src={image}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover opacity-35"
                  />
                ) : null}
                <span className="absolute inset-0 bg-white/45" />
                {row.status === "visited" ? (
                  <img
                    src={visitedStamp}
                    alt="Visitado"
                    className="absolute right-2 top-2 z-20 w-28 rotate-[-8deg] object-contain mix-blend-multiply opacity-90"
                  />
                ) : (
                  <span
                    className="relative z-10 self-center rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white"
                    style={{ backgroundColor: statusColor(row.status) }}
                  >
                    {row.status === "ongoing" ? "En curso" : "Planificado"}
                  </span>
                )}
                <span className="relative z-10 text-[11px] text-ink/65">
                  {row.essentialPlaces} imprescindibles
                </span>
                <div className="relative z-10">
                  <h3 className="font-display text-lg font-bold text-ink">{row.country}</h3>
                  {metrics.has("lived") ? (
                    <p className="text-xs text-ink/75">
                      {livedValue(row).value}
                    </p>
                  ) : null}
                  <p className="mt-1 text-[11px] text-ink/65">
                    {row.cities} ciudades · {row.trips} viajes
                  </p>
                </div>
              </Link>
            </div>
          );
        })}
    </div>
  );
}

function PassportView({
  rows,
  profile,
  profileAvatarPhoto,
  countryRoute,
  figureSettings,
  publicMode,
}: {
  rows: CountryRow[];
  profile: any;
  profileAvatarPhoto: string | null;
  countryRoute: string;
  figureSettings: CountryFigureSettings | null;
  publicMode: boolean;
}) {
  const [spread, setSpread] = useState(0);
  const navigate = useNavigate();
  const openCountry = (country: string, countryTab: "trips" | "cities" | "places") => {
    navigate({
      to: countryRoute as any,
      params: { country } as any,
      search: { countryTab, view: "table" } as any,
    });
  };
  const orderedRows = useMemo(
    () => [...rows].sort((a, b) => b.visits - a.visits || a.country.localeCompare(b.country)),
    [rows],
  );
  const totalSpreads = Math.max(1, Math.ceil((orderedRows.length + 1) / 2));
  const currentSpread = Math.min(spread, totalSpreads - 1);
  const leftIndex = currentSpread * 2;
  const rightIndex = leftIndex + 1;
  const birthDate = publicMode ? "2026-10-12" : profile?.birth_date;
  const issueDate = publicMode ? "2026-10-12" : profile?.created_at;
  const expiryDate = issueDate
    ? new Date(new Date(issueDate).setFullYear(new Date(issueDate).getFullYear() + 10))
    : null;
  const profileName = publicMode ? "Pepa de Candelaria" : profile?.display_name || "Viajero";
  const birthCity = publicMode ? profile?.birth_city || "Bogotá" : profile?.birth_city || "—";
  const residenceCity = publicMode
    ? profile?.residence_city || "Bogotá"
    : profile?.residence_city || profile?.birth_city || "—";
  const residenceCountry = publicMode
    ? profile?.residence_country || profile?.country || "Colombia"
    : profile?.residence_country || profile?.country || "—";

  return (
    <section className="relative mx-auto w-full max-w-7xl overflow-hidden rounded-[2rem] bg-[#201811] p-2 shadow-2xl sm:p-4">
      <div
        className="relative grid min-h-[min(60vh,620px)] grid-cols-1 gap-2 overflow-hidden rounded-[1.5rem] bg-[#f4ecd8] p-3 sm:grid-cols-2 sm:gap-3 sm:p-4"
      >
        <div className="pointer-events-none absolute bottom-3 left-1/2 top-3 z-20 hidden -translate-x-1/2 sm:block">
          <div className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 rounded-full bg-[#704728]" />
          <div className="absolute inset-y-0 left-1/2 -translate-x-[7px] border-l-2 border-dashed border-[#704728]/65" />
          <div className="absolute inset-y-0 left-1/2 translate-x-[5px] border-l-2 border-dashed border-[#704728]/65" />
        </div>
        <div className="pointer-events-none absolute left-3 right-3 top-1/2 z-20 h-8 -translate-y-1/2 sm:hidden">
          <div className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#704728]" />
          <div className="absolute left-0 right-0 top-1/2 -translate-y-[9px] border-t-2 border-dashed border-[#704728]/65" />
          <div className="absolute left-0 right-0 top-1/2 translate-y-[6px] border-t-2 border-dashed border-[#704728]/65" />
        </div>
        <PassportPage className="relative z-10">
          {leftIndex === 0 ? (
            <PassportIdentity
              publicMode={publicMode}
              profile={profile}
              profileAvatarPhoto={profileAvatarPhoto}
              profileName={profileName}
              birthDate={birthDate}
              issueDate={issueDate}
              expiryDate={expiryDate}
              birthCity={birthCity}
              residenceCity={residenceCity}
              residenceCountry={residenceCountry}
            />
          ) : (
            <PassportCountryCard row={orderedRows[leftIndex - 1]} figureSettings={figureSettings} onNavigate={(tab) => openCountry(orderedRows[leftIndex - 1]?.country ?? "", tab)} />
          )}
        </PassportPage>
        <PassportPage className="relative z-10">
          {rightIndex === 1 ? (
            <PassportCountryCard row={orderedRows[0]} figureSettings={figureSettings} onNavigate={(tab) => openCountry(orderedRows[0]?.country ?? "", tab)} />
          ) : (
            <PassportCountryCard row={orderedRows[rightIndex - 1]} figureSettings={figureSettings} onNavigate={(tab) => openCountry(orderedRows[rightIndex - 1]?.country ?? "", tab)} />
          )}
        </PassportPage>
        <button
          type="button"
          aria-label="Página anterior"
          disabled={currentSpread === 0}
          onClick={() => setSpread((value) => Math.max(0, value - 1))}
          className="absolute left-4 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md transition hover:bg-white disabled:pointer-events-none disabled:opacity-20"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button
          type="button"
          aria-label="Página siguiente"
          disabled={currentSpread >= totalSpreads - 1}
          onClick={() => setSpread((value) => Math.min(totalSpreads - 1, value + 1))}
          className="absolute right-4 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-md transition hover:bg-white disabled:pointer-events-none disabled:opacity-20"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-white/70">
        Página {currentSpread + 1} de {totalSpreads}
      </p>
    </section>
  );
}

function PassportPage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`min-h-[310px] overflow-hidden rounded-xl border border-[#c6b58e]/70 bg-[#fffaf0]/75 p-4 shadow-inner sm:min-h-[min(54vh,560px)] sm:p-5 ${className}`}>
      {children}
    </div>
  );
}

function PassportIdentity({
  publicMode,
  profile,
  profileAvatarPhoto,
  profileName,
  birthDate,
  issueDate,
  expiryDate,
  birthCity,
  residenceCity,
  residenceCountry,
}: any) {
  const formatDate = (value: string | null | undefined) =>
    value ? new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "—";
  return (
    <div className="flex h-full flex-col gap-3 text-ink sm:gap-3">
      <div className="flex items-center justify-between border-b border-ink/20 pb-2 sm:pb-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-ink/60">Pasaporte</p>
          <h2 className="font-display text-2xl font-bold">Travesías</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-3xl">🌍</span>
          <Link
            to={publicMode ? "/explore/profile" : "/profile"}
            search={(publicMode ? undefined : { open: false }) as any}
            aria-label={publicMode ? "Ver perfil público" : "Ver mi perfil"}
            title={publicMode ? "Perfil público" : "Mi perfil"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/25 text-ink transition hover:bg-ink/10"
          >
            <UserRound className="h-5 w-5" />
          </Link>
        </div>
      </div>
      <div className="grid flex-1 gap-4 sm:grid-cols-[130px_1fr] sm:gap-4">
        <div className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-lg border border-ink/20 bg-white/60">
          {profileAvatarPhoto ? (
            <HeicImage
              storagePath={profileAvatarPhoto}
              alt={profileName}
              className="h-full w-full object-cover"
              loading="eager"
            />
          ) : publicMode && profile?.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profileName}
              className="h-full w-full object-cover"
              loading="eager"
            />
          ) : publicMode ? (
            <img
              src={publicPassportTraveler}
              alt="Pepa de Candelaria"
              className="h-full w-full object-cover"
              loading="eager"
            />
          ) : profileAvatarPhoto ? (
            <HeicImage
              storagePath={profileAvatarPhoto}
              alt="Foto del viajero"
              className="h-full w-full object-cover"
              loading="eager"
            />
          ) : profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="Foto del viajero" className="h-full w-full object-cover" />
          ) : (
            <UserRound className="h-24 w-24 stroke-[1.2] text-ink/60" />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
          <PassportField label="Nombre" value={profileName} wide />
          <PassportField label="Nacionalidad" value={publicMode ? profile?.country || "Colombiana" : profile?.country || "—"} />
          <PassportField label="Fecha de nacimiento" value={formatDate(birthDate)} />
          <PassportField label="Lugar de nacimiento" value={`${birthCity}, ${publicMode ? profile?.country || "Colombia" : profile?.country || "—"}`} />
          <PassportField label="Residencia" value={`${residenceCity}, ${residenceCountry}`} />
          <PassportField label="Expedición" value={formatDate(issueDate)} />
          <PassportField label="Caducidad" value={formatDate(expiryDate?.toISOString())} />
        </div>
      </div>
      <p className="text-right text-[10px] uppercase tracking-[0.18em] text-ink/45">Documento de viajero</p>
    </div>
  );
}

function PassportField({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <p className="text-[9px] uppercase tracking-[0.14em] text-ink/50">{label}</p>
      <p className="break-words border-b border-ink/15 pb-1 text-[13px] font-medium leading-tight sm:text-sm">{value}</p>
    </div>
  );
}

function PassportCountryCard({
  row,
  figureSettings,
  onNavigate,
}: {
  row?: CountryRow;
  figureSettings: CountryFigureSettings | null;
  onNavigate: (countryTab: "trips" | "cities" | "places") => void;
}) {
  if (!row) return <div className="h-full" />;
  const image = flagUrl(row.country);
  const figure = countryFigure(row.country, figureSettings);
  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/70 p-4 shadow-lg sm:p-5" style={{ transform: "rotate(-1deg)" }}>
      {image ? <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" /> : null}
      <span className="absolute inset-0 bg-white/45" />
      <div className="relative z-10 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="order-2 sm:order-1">
          <p className="text-[10px] uppercase tracking-[0.2em] text-ink/60">País</p>
          <h3 className="font-display text-2xl font-bold text-ink">{row.country}</h3>
        </div>
        <div className="order-1 self-start sm:order-2 sm:ml-auto">
          {row.status === "visited" ? (
            <img src={visitedStamp} alt="Visitado" className="w-24 rotate-[-8deg] mix-blend-multiply sm:w-36" />
          ) : (
            <span className="rounded-full px-2 py-1 text-[9px] font-semibold uppercase text-white sm:text-[10px]" style={{ backgroundColor: statusColor(row.status) }}>
              {row.status === "ongoing" ? "En curso" : "Planificado"}
            </span>
          )}
        </div>
      </div>
      <div className="relative z-10 mt-3 grid grid-cols-2 gap-2 text-sm text-ink/80 sm:mt-4 sm:gap-3">
        <PassportStat label="Visitas" value={row.visits.toLocaleString()} />
        <PassportStat label={livedValue(row).label} value={livedValue(row).value} />
        <PassportStat
          className="col-span-2"
          label="Ciudades"
          value={row.cities.toLocaleString()}
          onClick={() => onNavigate("cities")}
          detail={row.topCities.length
            ? row.topCities
                .map((city) => `${city.name} (${city.days.toLocaleString("es-ES")} d)`)
                .join(" · ")
            : undefined}
        />
        <PassportStat
          className="col-span-2"
          label="Lugares imprescindibles"
          value={row.essentialPlaces.toLocaleString()}
          detail={row.topEssentialPlaces.length ? row.topEssentialPlaces.join(" · ") : undefined}
          onClick={() => onNavigate("places")}
        />
      </div>
      <div className="relative z-10 grid grid-cols-2 gap-2 border-t border-ink/15 pt-2 text-xs text-ink/75 sm:gap-3 sm:pt-3">
        <PassportStat compact label="Fecha desde" value={formatPassportDate(row.firstVisit)} />
        {row.lastVisit ? <PassportStat compact label="Fecha hasta" value={formatPassportDate(row.lastVisit)} /> : null}
      </div>
      <div className="relative z-10 mt-auto flex items-end justify-between gap-3 pt-4 sm:pt-6">
        <span className="text-6xl drop-shadow-md" role="img" aria-label={`Imagen de ${row.country}`}>{figure || "🌍"}</span>
      </div>
    </div>
  );
}

function PassportStat({
  label,
  value,
  detail,
  className = "",
  compact = false,
  onClick,
}: {
  label: string;
  value: string;
  detail?: string;
  className?: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <p className="text-[8px] uppercase tracking-wide text-ink/55 sm:text-[9px]">{label}</p>
      <p className={`whitespace-nowrap font-display text-base text-ink sm:text-lg ${compact ? "font-normal text-[11px] sm:font-bold sm:text-lg" : "font-bold"}`}>{value}</p>
      {detail ? <p className="truncate text-[10px] font-medium text-ink/70 sm:text-xs">{detail}</p> : null}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={`rounded-lg border border-ink/15 bg-white/35 p-1.5 text-left transition hover:bg-white/60 sm:p-2 ${className}`}>
      {content}
    </button>
  ) : (
    <div className={`rounded-lg border border-ink/15 bg-white/35 p-1.5 sm:p-2 ${className}`}>{content}</div>
  );
}

function formatPassportDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("es-ES");
}
