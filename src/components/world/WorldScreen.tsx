import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LocateFixed, MapPin, Moon, Navigation, Pause, Play, Search, Sun, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { WorldCityDialog } from "@/components/world/WorldCityDialog";
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { getHeicPreview, isHeicSource } from "@/lib/heic";
import { getPhotoUrl } from "@/lib/photo-url";
import { hasMapsKey, loadMaps } from "@/lib/gmaps";
import globe1 from "@/assets/world/world-1.png";
import globe2 from "@/assets/world/world-2.png";
import globe3 from "@/assets/world/world-3.png";
import globe4 from "@/assets/world/world-4.png";
import globe5 from "@/assets/world/world-5.png";
import globe6 from "@/assets/world/world-6.png";
import globe7 from "@/assets/world/world-7.png";
import globe8 from "@/assets/world/world-8.png";
import skyDay from "@/assets/world/sky-day.png";
import skyNight from "@/assets/world/sky-night.png";
import skySunset from "@/assets/world/sky-sunset.png";
import skySunrise from "@/assets/world/sky-sunrise.png";

type LocationPoint = {
  id?: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  googleMapsUrl?: string;
};

type CityRow = LocationPoint & {
  id: string;
  user_id?: string;
  visibility?: string;
  cover_url?: string | null;
  created_at?: string | null;
};
type CityQueryRow = Omit<CityRow, "city"> & { name: string };
type GoogleLocationSuggestion = { description: string; placeId: string };
type GooglePrediction = { description: string; place_id: string };
type GoogleAddressComponent = { long_name?: string; types?: string[] };
type GoogleGeocodeResult = {
  address_components?: GoogleAddressComponent[];
  geometry?: { location?: { lat: () => number; lng: () => number } };
};
type GooglePlaceDetails = GoogleGeocodeResult & {
  name?: string;
  formatted_address?: string;
  url?: string;
};
type GoogleMapsApi = {
  maps: {
    places: {
      AutocompleteService: new () => {
        getPlacePredictions: (
          request: { input: string; types: string[] },
          callback: (predictions: GooglePrediction[] | null, status: string) => void,
        ) => void;
      };
      PlacesService: new (container: HTMLElement) => {
        getDetails: (
          request: { placeId: string; fields: string[] },
          callback: (place: GooglePlaceDetails | null, status: string) => void,
        ) => void;
      };
    };
  };
};
type TripRow = {
  id: string;
  name: string;
  start_date?: string | null;
  visibility?: string;
  user_id?: string;
};
type PlaceRow = {
  id: string;
  name: string;
  city_id: string;
  relevance?: string;
  rating?: number | null;
  visibility?: string;
};

type GlobeFrameCalibration = {
  index: number;
  centerLng: number;
  centerLat: number;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function localHour(lng: number) {
  const utc = new Date();
  const utcHours = utc.getUTCHours() + utc.getUTCMinutes() / 60;
  return (utcHours + lng / 15 + 24) % 24;
}

function skyMode(lng: number) {
  const hour = localHour(lng);
  if (hour >= 6.5 && hour < 17.5) return "day";
  if (hour >= 17.5 && hour < 19.5) return "sunset";
  if (hour >= 5 && hour < 6.5) return "sunrise";
  return "night";
}

function moonPhase() {
  const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14);
  const synodicMonth = 29.530588853;
  const age = ((Date.now() - knownNewMoon) / 86400000) % synodicMonth;
  return Math.round(((age < 0 ? age + synodicMonth : age) / synodicMonth) * 8) % 8;
}

function formatLocation(point?: LocationPoint | null) {
  return point ? `${point.city}, ${point.country}` : "Selecciona una ubicación";
}

function nearestCity(cities: CityRow[], lat: number, lng: number) {
  return cities.reduce<CityRow | null>((nearest, city) => {
    const distance = Math.hypot(Number(city.lat) - lat, Number(city.lng) - lng);
    if (!nearest) return city;
    const previous = Math.hypot(Number(nearest.lat) - lat, Number(nearest.lng) - lng);
    return distance < previous ? city : nearest;
  }, null);
}

function resolveText(cities: CityRow[], text: string) {
  const q = normalize(text);
  if (!q) return null;
  const match =
    cities.find((city) => normalize(`${city.city}, ${city.country}`) === q) ??
    cities.find((city) => normalize(city.city) === q) ??
    cities.find((city) => normalize(`${city.city} ${city.country}`).includes(q)) ??
    null;
  return match;
}

function markerPosition(point: LocationPoint | null, frame: GlobeFrameCalibration) {
  if (!point) return null;
  let delta = point.lng - frame.centerLng;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  const latitude = (point.lat * Math.PI) / 180;
  const latitudeCenter = (frame.centerLat * Math.PI) / 180;
  const longitude = (delta * Math.PI) / 180;
  const visible =
    Math.sin(latitudeCenter) * Math.sin(latitude) +
      Math.cos(latitudeCenter) * Math.cos(latitude) * Math.cos(longitude) >
    0.08;
  const x = Math.cos(latitude) * Math.sin(longitude);
  const y =
    Math.cos(latitudeCenter) * Math.sin(latitude) -
    Math.sin(latitudeCenter) * Math.cos(latitude) * Math.cos(longitude);
  return {
    left: `${50 + frame.offsetX + x * frame.scaleX}%`,
    top: `${50 + frame.offsetY - y * frame.scaleY}%`,
    x: 50 + frame.offsetX + x * frame.scaleX,
    y: 50 + frame.offsetY - y * frame.scaleY,
    hidden: !visible,
  };
}

function distanceInKm(from: LocationPoint | null, to: LocationPoint | null) {
  if (!from || !to) return null;
  const earthRadius = 6371;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const deltaLat = ((to.lat - from.lat) * Math.PI) / 180;
  const deltaLng = ((to.lng - from.lng) * Math.PI) / 180;
  const a =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function longitudeDistance(a: number, b: number) {
  const difference = Math.abs(a - b) % 360;
  return Math.min(difference, 360 - difference);
}

function isFarEnoughFromSelected(point: LocationPoint, selected: LocationPoint | null) {
  if (!selected) return true;
  return Math.abs(point.lat - selected.lat) >= 5 && longitudeDistance(point.lng, selected.lng) >= 5;
}

const globeFrameCalibrations: GlobeFrameCalibration[] = [
  // Calibrado con Madrid, París, Roma y El Cairo sobre world-1.png.
  {
    index: 0,
    centerLng: 10,
    centerLat: 18,
    scaleX: 54.1,
    scaleY: 55.3,
    offsetX: -3.0,
    offsetY: -3.9,
  },
  // Calibrado con Madrid, París, Roma, El Cairo, Moscú, Dubái y Mumbai sobre world-2.png.
  {
    index: 1,
    centerLng: 52.8,
    centerLat: 11.6,
    scaleX: 52.75,
    scaleY: 52.69,
    offsetX: -1.25,
    offsetY: 4.6,
  },
  // Calibrado con El Cairo, Moscú, Dubái, Mumbai, Bangkok y Manila sobre world-3.png.
  {
    index: 2,
    centerLng: 72,
    centerLat: 21,
    scaleX: 61.9,
    scaleY: 51.3,
    offsetX: -7.6,
    offsetY: -1.7,
  },
  // Calibrado con Dubái, Mumbai, Bangkok, Chiang Rai, Manila y Sídney sobre world-4.png.
  {
    index: 3,
    centerLng: 103,
    centerLat: 7,
    scaleX: 51.3,
    scaleY: 43.9,
    offsetX: -1.2,
    offsetY: 4.2,
  },
  // Calibrado con Dubái, Mumbai, Bangkok, Tokio y Sídney sobre world-5.png.
  {
    index: 4,
    centerLng: 131.9,
    centerLat: -3.2,
    scaleX: 50.06,
    scaleY: 51.47,
    offsetX: 0.03,
    offsetY: 6.39,
  },
  // Calibrado con Ciudad de México, Miami, Cartagena de Indias y São Paulo sobre world-6.png.
  {
    index: 5,
    centerLng: -102.6,
    centerLat: 18,
    scaleX: 67.49,
    scaleY: 48.48,
    offsetX: -7.97,
    offsetY: -6.9,
  },
  // Calibrado con Ciudad de México, Miami, Cartagena, São Paulo y Madrid sobre world-7.png.
  {
    index: 6,
    centerLng: -74,
    centerLat: 15,
    scaleX: 52.9,
    scaleY: 47.6,
    offsetX: 2.7,
    offsetY: 0.4,
  },
  // Calibrado con Ciudad de México, Miami, Cartagena, São Paulo y Madrid sobre world-8.png.
  {
    index: 7,
    centerLng: -64,
    centerLat: 19,
    scaleX: 63,
    scaleY: 53.7,
    offsetX: -2.3,
    offsetY: -0.7,
  },
];

function globeFrame(centerLng: number) {
  if (centerLng < -130) return globeFrameCalibrations[5];
  if (centerLng < -95) return globeFrameCalibrations[6];
  if (centerLng < -45) return globeFrameCalibrations[7];
  if (centerLng < 35) return globeFrameCalibrations[0];
  if (centerLng < 85) return globeFrameCalibrations[1];
  if (centerLng < 125) return globeFrameCalibrations[2];
  if (centerLng < 165) return globeFrameCalibrations[3];
  return globeFrameCalibrations[4];
}

function globeFrameFromIndex(index: number) {
  return globeFrameCalibrations[
    ((index % globeFrameCalibrations.length) + globeFrameCalibrations.length) %
      globeFrameCalibrations.length
  ];
}

function WorldGlobe({
  origin,
  destination,
  centerLng,
  frameIndex,
  spotlights,
  routeFrom,
  routeTo,
  onOpenCity,
}: {
  origin: LocationPoint | null;
  destination: LocationPoint | null;
  centerLng: number;
  frameIndex?: number;
  spotlights: LocationPoint[];
  routeFrom?: LocationPoint | null;
  routeTo?: LocationPoint | null;
  onOpenCity: (point: LocationPoint) => void;
}) {
  const globeFrames = [globe1, globe2, globe3, globe4, globe5, globe6, globe7, globe8];
  const frame = frameIndex === undefined ? globeFrame(centerLng) : globeFrameFromIndex(frameIndex);
  const originPosition = markerPosition(origin, frame);
  const destinationPosition = markerPosition(destination, frame);
  const spotlightMarkers = spotlights
    .map((spotlight) => ({ city: spotlight, position: markerPosition(spotlight, frame) }))
    .filter(
      (
        item,
      ): item is {
        city: LocationPoint;
        position: NonNullable<ReturnType<typeof markerPosition>>;
      } => Boolean(item.position && !item.position.hidden),
    );
  const lineFrom = routeFrom !== undefined ? routeFrom : origin;
  const lineTo = routeTo !== undefined ? routeTo : destination;
  const distance = distanceInKm(lineFrom, lineTo);
  return (
    <div className="relative mx-auto aspect-square w-[min(82vw,440px)] min-w-[260px] max-w-[440px] lg:w-[min(48vw,560px)] lg:max-w-[560px]">
      <div className="absolute -inset-5 rounded-full bg-cyan-200/10 blur-3xl" />
      <div className="absolute inset-0 overflow-hidden rounded-full bg-[#071c32] shadow-[inset_-45px_-20px_70px_rgba(0,0,0,.7),0_0_55px_rgba(140,225,255,.4)]">
        {globeFrames.map((source, index) => (
          <img
            key={source}
            src={source}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700"
            style={{ opacity: index === frame.index ? 1 : 0, transform: "scale(1.08)" }}
          />
        ))}
        {lineFrom && lineTo && (() => {
          const fromPosition = markerPosition(lineFrom, frame);
          const toPosition = markerPosition(lineTo, frame);
          if (!fromPosition || !toPosition || fromPosition.hidden || toPosition.hidden) return null;
          return (
          <svg
            className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              x1={fromPosition.x}
              y1={fromPosition.y}
              x2={toPosition.x}
              y2={toPosition.y}
              stroke="rgba(255,255,255,.9)"
              strokeDasharray="1.4 1.4"
              strokeWidth=".55"
              vectorEffect="non-scaling-stroke"
            />
            {distance !== null && (
              <g
                transform={`translate(${(fromPosition.x + toPosition.x) / 2} ${(fromPosition.y + toPosition.y) / 2})`}
              >
                <text x="0" y=".8" fill="white" fontSize="2.5" textAnchor="middle">
                  {distance.toLocaleString("es-ES")} km
                </text>
              </g>
            )}
          </svg>
          );
        })()}
        {originPosition && !originPosition.hidden && (
          <button
            type="button"
            title={`Origen: ${formatLocation(origin)}`}
            onClick={() => origin && onOpenCity(origin)}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-emerald-400 p-1.5 shadow-[0_0_0_6px_rgba(52,211,153,.2),0_0_22px_rgba(255,255,255,.8)] transition hover:scale-125"
            style={{ left: originPosition.left, top: originPosition.top }}
          >
            <MapPin className="h-4 w-4 text-emerald-950" />
          </button>
        )}
        {destinationPosition && !destinationPosition.hidden && (
          <button
            type="button"
            title={`Destino: ${formatLocation(destination)}`}
            onClick={() => destination && onOpenCity(destination)}
            className="absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-rose-400 p-1.5 shadow-[0_0_0_6px_rgba(251,113,133,.2),0_0_22px_rgba(255,255,255,.8)] transition hover:scale-125"
            style={{ left: destinationPosition.left, top: destinationPosition.top }}
          >
            <Navigation className="h-4 w-4 rotate-45 text-rose-950" />
          </button>
        )}
        {spotlightMarkers.map(({ city, position }) => (
          <button
            key={`${city.id ?? city.city}-${city.lat}-${city.lng}`}
            type="button"
            title={`Ciudad: ${formatLocation(city)}`}
            onClick={() => onOpenCity(city)}
            className="group absolute z-10 h-9 min-w-9 -translate-x-1/2 -translate-y-1/2"
            style={{ left: position.left, top: position.top }}
          >
            <span className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-white shadow-[0_0_18px_7px_rgba(253,224,71,.95)] [clip-path:polygon(50%_0,63%_37%,100%_50%,63%_63%,50%_100%,37%_63%,0_50%,37%_37%)] animate-[pulse_1.35s_ease-in-out_infinite]" />
            <span className="absolute left-1/2 top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_9px_3px_rgba(253,224,71,.9)] animate-[pulse_1.35s_ease-in-out_infinite]" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_9px_3px_rgba(253,224,71,.9)] animate-[pulse_1.35s_ease-in-out_infinite] [animation-delay:180ms]" />
            <span className="absolute left-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_9px_3px_rgba(253,224,71,.9)] animate-[pulse_1.35s_ease-in-out_infinite] [animation-delay:360ms]" />
            <span className="absolute right-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_9px_3px_rgba(253,224,71,.9)] animate-[pulse_1.35s_ease-in-out_infinite] [animation-delay:540ms]" />
            <span className="absolute left-[calc(100%+0.35rem)] top-1/2 -translate-y-1/2 whitespace-nowrap text-left text-[10px] font-medium leading-none text-white drop-shadow-[0_1px_3px_rgba(0,0,0,.9)] sm:text-xs">
              {city.city}
            </span>
          </button>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-[-1rem] text-center text-[10px] uppercase tracking-[.18em] text-white/60">
        Oeste · este · norte · sur
      </div>
    </div>
  );
}

function InfoCard({
  icon,
  label,
  value,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="group flex min-h-16 flex-1 items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 py-2.5 text-left backdrop-blur transition hover:-translate-y-1 hover:bg-white/20 disabled:cursor-default"
    >
      <span className="rounded-xl bg-white/15 p-2 text-accent">{icon}</span>
      <span>
        <span className="block text-[10px] uppercase tracking-[.18em] text-white/55">{label}</span>
        <span className="mt-1 block font-display text-lg font-semibold text-white">{value}</span>
      </span>
      <ArrowRight className="ml-auto h-4 w-4 text-white/40 transition group-hover:translate-x-1" />
    </button>
  );
}

export function WorldScreen() {
  const navigate = useNavigate();
  const [userId, setUserId] = useState<string | null>(null);
  const [originText, setOriginText] = useState("");
  const [destinationText, setDestinationText] = useState("");
  const [origin, setOrigin] = useState<LocationPoint | null>(null);
  const [destination, setDestination] = useState<LocationPoint | null>(null);
  const [locationStatus, setLocationStatus] = useState("");
  const [registeredCitiesOnly, setRegisteredCitiesOnly] = useState(true);
  const [googleSuggestions, setGoogleSuggestions] = useState<GoogleLocationSuggestion[]>([]);
  const [activeLocationField, setActiveLocationField] = useState<"origin" | "destination" | null>(
    null,
  );
  const googleSearchRequest = useRef(0);
  const [autoFrame, setAutoFrame] = useState(0);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [journeyStarted, setJourneyStarted] = useState(false);
  const [journeyPlaying, setJourneyPlaying] = useState(false);
  const [journeyIndex, setJourneyIndex] = useState(0);
  const [coverViewerOpen, setCoverViewerOpen] = useState(false);
  const [cityDialogId, setCityDialogId] = useState<string | null>(null);
  const [externalCityDialog, setExternalCityDialog] = useState<LocationPoint | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);
  const { data: cities = [] } = useQuery<CityRow[]>({
    queryKey: ["world-cities", userId],
    queryFn: async () => {
      const rows: CityQueryRow[] = [];
      for (let from = 0; ; from += 1000) {
        let q = supabase
          .from("cities")
          .select("id,name,country,lat,lng,user_id,visibility,cover_url,created_at")
          .not("lat", "is", null)
          .not("lng", "is", null);
        if (userId) q = q.eq("user_id", userId);
        else q = q.eq("visibility", "public");
        const { data, error } = await q.order("name").range(from, from + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return rows.map((row) => ({ ...row, city: row.name }) as CityRow);
    },
  });
  const cityIdsKey = useMemo(() => cities.map((city) => city.id).sort().join(","), [cities]);
  const { data: cityVisits = {} } = useQuery<Record<string, { date: string | null; key: string }>>({
    queryKey: ["world-city-visits", cityIdsKey],
    enabled: cities.length > 0,
    queryFn: async () => {
      const ids = cities.map((city) => city.id);
      const result: Record<string, { date: string | null; key: string }> = {};
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase
          .from("trip_cities")
          .select("city_id,position,trips!inner(start_date)")
          .in("city_id", ids.slice(i, i + 200));
        if (error) throw error;
        for (const row of (data ?? []) as Array<{
          city_id: string;
          position: number;
          trips: { start_date: string | null } | null;
        }>) {
          const date = row.trips?.start_date ?? null;
          const key = `${date ?? "9999-12-31"}|${String(row.position).padStart(5, "0")}`;
          const current = result[row.city_id];
          if (!current || key < current.key) result[row.city_id] = { date, key };
        }
      }
      return result;
    },
  });
  const sortedCities = useMemo(
    () =>
      [...cities].sort((a, b) => {
        const aKey = cityVisits[a.id]?.key ?? `~${a.created_at ?? ""}`;
        const bKey = cityVisits[b.id]?.key ?? `~${b.created_at ?? ""}`;
        return aKey.localeCompare(bKey) || normalize(a.city).localeCompare(normalize(b.city), "es");
      }),
    [cities, cityVisits],
  );
  const visitLabel = (cityId: string) => {
    const date = cityVisits[cityId]?.date;
    if (!date) return "Sin fecha";
    const d = new Date(`${date.slice(0, 10)}T12:00:00`);
    return Number.isNaN(d.getTime())
      ? "Sin fecha"
      : d.toLocaleDateString("es-ES", { month: "short", year: "numeric" });
  };
  const journeyListRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    journeyListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [journeyIndex]);
  const { data: cityCovers = {} } = useQuery<Record<string, string>>({
    queryKey: ["world-city-covers", cities.map((city) => city.id).join(",")],
    enabled: cities.length > 0,
    queryFn: async () => {
      const result: Record<string, string> = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("photos")
          .select("city_id,storage_path,created_at")
          .in("city_id", cities.map((city) => city.id))
          .eq("is_cover", true)
          .not("storage_path", "is", null)
          .order("created_at", { ascending: false })
          .range(from, from + 999);
        if (error) throw error;
        for (const photo of data ?? []) {
          if (photo.city_id && photo.storage_path && !result[photo.city_id]) {
            result[photo.city_id] = photo.storage_path;
          }
        }
        if (!data || data.length < 1000) break;
      }
      return result;
    },
  });
  const journeyCity = journeyStarted ? sortedCities[journeyIndex] ?? null : null;
  const previousJourneyCity = journeyStarted && journeyIndex > 0 ? sortedCities[journeyIndex - 1] ?? null : null;
  const journeyCover = journeyCity ? cityCovers[journeyCity.id] ?? journeyCity.cover_url ?? null : null;
  useEffect(() => {
    if (!sortedCities.length) {
      setJourneyIndex(0);
      setJourneyStarted(false);
      setJourneyPlaying(false);
      return;
    }
    setJourneyIndex((current) => Math.min(current, sortedCities.length - 1));
  }, [sortedCities.length]);
  useEffect(() => {
    if (!journeyPlaying || sortedCities.length < 2) return;
    const timer = window.setInterval(() => {
      setJourneyIndex((current) => {
        if (current >= sortedCities.length - 1) {
          setJourneyPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [journeyPlaying, sortedCities.length]);
  useEffect(() => {
    const nextCity = sortedCities[journeyIndex + 1];
    const nextStoragePath = nextCity ? cityCovers[nextCity.id] : null;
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
  }, [cityCovers, journeyIndex, sortedCities]);
  const hasManualLocation = Boolean(origin || destination);
  useEffect(() => {
    if (hasManualLocation) return;
    const timer = window.setInterval(() => setAutoFrame((current) => (current + 1) % 8), 6400);
    return () => window.clearInterval(timer);
  }, [hasManualLocation]);
  const destinationCity = useMemo(
    () => (destination?.id ? cities.find((city) => city.id === destination.id) : null),
    [cities, destination],
  );
  const { data: tripLinks = [] } = useQuery<TripRow[]>({
    queryKey: ["world-destination-trips", destinationCity?.id, userId],
    enabled: !!destinationCity?.id,
    queryFn: async () => {
      const links =
        (await supabase.from("trip_cities").select("trip_id").eq("city_id", destinationCity!.id))
          .data ?? [];
      if (!links.length) return [];
      let q = supabase
        .from("trips")
        .select("id,name,start_date,visibility,user_id")
        .in(
          "id",
          links.map((x) => x.trip_id),
        );
      if (userId) q = q.eq("user_id", userId);
      else q = q.eq("visibility", "public");
      return ((await q.order("start_date", { ascending: false })).data ?? []) as TripRow[];
    },
  });
  const { data: essentialPlaces = [] } = useQuery<PlaceRow[]>({
    queryKey: ["world-destination-places", destinationCity?.id, userId],
    enabled: !!destinationCity?.id,
    queryFn: async () => {
      let q = supabase
        .from("places")
        .select("id,name,city_id,relevance,rating,visibility")
        .eq("city_id", destinationCity!.id)
        .eq("relevance", "imprescindible")
        .eq("rating", 5);
      if (userId) q = q.eq("user_id", userId);
      else q = q.eq("visibility", "public");
      return ((await q.order("rating", { ascending: false }).order("name")).data ??
        []) as PlaceRow[];
    },
  });
  const autoFrameDetails = globeFrameFromIndex(autoFrame);
  const journeyFrame = journeyCity ? globeFrame(journeyCity.lng) : null;
  const sky = journeyCity
    ? skyMode(journeyCity.lng)
    : hasManualLocation
    ? skyMode(destination?.lng ?? origin?.lng ?? 0)
    : (["day", "sunset", "night", "sunrise"] as const)[autoFrame % 4];
  const centerLng = journeyCity
    ? journeyCity.lng
    : hasManualLocation
    ? (destination?.lng ?? origin?.lng ?? 0)
    : autoFrameDetails.centerLng;
  const activeFrame = journeyFrame ?? (hasManualLocation ? globeFrame(centerLng) : globeFrameFromIndex(autoFrame));
  const eligibleSpotlightCities = useMemo(
    () =>
      sortedCities.filter((city) => {
        const position = markerPosition(city, activeFrame);
        return (
          position &&
          !position.hidden &&
          isFarEnoughFromSelected(city, origin) &&
          isFarEnoughFromSelected(city, destination)
        );
      }),
    [sortedCities, activeFrame, origin, destination, journeyCity],
  );
  useEffect(() => {
    if (!eligibleSpotlightCities.length) {
      setSpotlightIndex(0);
      return;
    }
    setSpotlightIndex((current) => current % eligibleSpotlightCities.length);
    const timer = window.setInterval(
      () => setSpotlightIndex((current) => (current + 1) % eligibleSpotlightCities.length),
      3600,
    );
    return () => window.clearInterval(timer);
  }, [eligibleSpotlightCities.length]);
  const spotlights = useMemo(() => {
    if (journeyCity) return [journeyCity];
    if (!eligibleSpotlightCities.length) return [];
    const selected: CityRow[] = [];
    for (let offset = 0; offset < eligibleSpotlightCities.length; offset += 1) {
      const candidate =
        eligibleSpotlightCities[(spotlightIndex + offset) % eligibleSpotlightCities.length];
      if (selected.every((active) => isFarEnoughFromSelected(candidate, active))) {
        selected.push(candidate);
        if (selected.length === 3) break;
      }
    }
    return selected;
  }, [eligibleSpotlightCities, spotlightIndex, journeyCity]);
  const skyImage =
    sky === "day" ? skyDay : sky === "night" ? skyNight : sky === "sunset" ? skySunset : skySunrise;
  const applyText = (
    text: string,
    setter: (value: string) => void,
    setPoint: (value: LocationPoint | null) => void,
  ) => {
    setter(text);
    const point = resolveText(cities, text);
    setPoint(point);
    setLocationStatus(point ? "" : text ? "Selecciona una ubicación de la lista" : "");
  };
  const searchGoogleLocations = async (text: string, field: "origin" | "destination") => {
    setActiveLocationField(field);
    setGoogleSuggestions([]);
    const requestId = ++googleSearchRequest.current;
    if (!text.trim()) return;
    if (!hasMapsKey) {
      setLocationStatus(
        "No hay una clave de Google Maps disponible para buscar ubicaciones externas",
      );
      return;
    }
    try {
      await loadMaps();
      const googleMaps = (window as unknown as { google: GoogleMapsApi }).google.maps;
      const service = new googleMaps.places.AutocompleteService();
      service.getPlacePredictions(
        { input: text, types: ["geocode", "establishment"] },
        (predictions: GooglePrediction[] | null, status: string) => {
          if (requestId !== googleSearchRequest.current) return;
          if (status !== "OK" || !predictions) {
            setGoogleSuggestions([]);
            return;
          }
          setGoogleSuggestions(
            predictions.slice(0, 6).map((prediction) => ({
              description: prediction.description,
              placeId: prediction.place_id,
            })),
          );
        },
      );
    } catch {
      setLocationStatus("No se pudo cargar la búsqueda de Google Maps");
    }
  };
  const selectGoogleLocation = async (
    suggestion: GoogleLocationSuggestion,
    field: "origin" | "destination",
  ) => {
    setLocationStatus("Recuperando la ubicación seleccionada…");
    try {
      await loadMaps();
      const googleMaps = (window as unknown as { google: GoogleMapsApi }).google.maps;
      const service = new googleMaps.places.PlacesService(document.createElement("div"));
      service.getDetails(
        {
          placeId: suggestion.placeId,
          fields: ["name", "formatted_address", "address_components", "geometry", "url"],
        },
        (result: GooglePlaceDetails | null, status: string) => {
          if (status !== "OK" || !result?.geometry?.location) {
            setLocationStatus("No se pudo recuperar la ubicación seleccionada");
            return;
          }
          const components = result.address_components ?? [];
          const component = (type: string) =>
            components.find((item) => item.types?.includes(type))?.long_name ?? "";
          const point: LocationPoint = {
            city:
              component("locality") ||
              component("postal_town") ||
              component("administrative_area_level_2") ||
              suggestion.description.split(",")[0],
            country: component("country"),
            lat: result.geometry.location.lat(),
            lng: result.geometry.location.lng(),
            googleMapsUrl:
              result.url ??
              `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${result.geometry.location.lat()},${result.geometry.location.lng()}`,
              )}&query_place_id=${encodeURIComponent(suggestion.placeId)}`,
          };
          const label = formatLocation(point);
          if (field === "origin") {
            setOrigin(point);
            setOriginText(label);
          } else {
            setDestination(point);
            setDestinationText(label);
          }
          setGoogleSuggestions([]);
          setActiveLocationField(null);
          setLocationStatus("");
        },
      );
    } catch {
      setLocationStatus("No se pudo recuperar la ubicación seleccionada");
    }
  };
  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus("Tu navegador no permite recuperar la ubicación");
      return;
    }
    setLocationStatus("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = nearestCity(cities, coords.latitude, coords.longitude);
        if (!point) {
          setLocationStatus("No hay una ciudad registrada cerca de tu ubicación");
          return;
        }
        setOrigin(point);
        setOriginText(formatLocation(point));
        setLocationStatus("");
      },
      () => setLocationStatus("No se pudo obtener la ubicación; puedes escribirla manualmente"),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };
  const openCity = (point: LocationPoint) => {
    if (point.id) {
      setExternalCityDialog(null);
      setCityDialogId(point.id);
      return;
    }
    if (point.googleMapsUrl) {
      setCityDialogId(null);
      setExternalCityDialog(point);
    }
  };
  const openCityPage = (point: LocationPoint) => {
    if (!point.id) return;
    void navigate({
      to: userId ? "/cities/$id" : "/explore/cities/$id",
      params: { id: point.id },
      ...(userId ? {} : { search: { placeId: undefined } }),
    } as never);
  };
  const openTrip = (tripId: string) =>
    void navigate({
      to: userId ? "/trips/$id" : "/explore/trips/$id",
      params: { id: tripId },
    } as never);
  const openPlaces = () =>
    void navigate({
      to: userId ? "/essential-places" : "/explore/essential-places",
      ...(userId ? {} : { search: { cityId: destinationCity?.id, placeId: undefined } }),
    } as never);
  const stopJourneyForManualLocation = () => {
    if (!journeyStarted) return;
    setJourneyStarted(false);
    setJourneyPlaying(false);
    setJourneyIndex(0);
  };
  const destinationResults = destinationCity ? (
    <div className="space-y-2.5">
      <p className="px-1 text-[11px] uppercase tracking-[.16em] text-white/55">
        {destinationCity.city} · {destinationCity.country}
      </p>
      <InfoCard
        icon={<MapPin className="h-4 w-4" />}
        label="Ciudad"
        value="Ver la ciudad"
        onClick={() => openCityPage(destinationCity)}
      />
      {tripLinks.length > 0 &&
        tripLinks.map((trip) => (
          <InfoCard
            key={trip.id}
            icon={<Navigation className="h-4 w-4" />}
            label="Viaje"
            value={trip.name}
            onClick={() => openTrip(trip.id)}
          />
        ))}
      {essentialPlaces.length > 0 && (
        <InfoCard
          icon={<span className="text-base">★</span>}
          label="Lugares imprescindibles"
          value={`${essentialPlaces.length} registrados`}
          onClick={openPlaces}
        />
      )}
    </div>
  ) : null;
  return (
    <main
      className="min-h-screen overflow-hidden bg-cover bg-center bg-no-repeat text-white transition-colors duration-1000"
      style={{
        backgroundImage: `linear-gradient(180deg, rgba(5, 15, 30, .25), rgba(5, 15, 30, .58)), url(${skyImage})`,
      }}
    >
      <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,.14),transparent_35%),linear-gradient(180deg,transparent,rgba(0,0,0,.28))]" />
      <SiteHeader />
      <div className="relative z-10 mx-auto max-w-[1500px] px-4 pb-8 pt-20 sm:px-8 lg:pt-16">
        <header className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">Tu mundo, de un vistazo</h1>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/10 px-3 py-2 text-xs text-white/70">
            {sky === "night" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}{" "}
            {sky === "day"
              ? "Día local"
              : sky === "sunset"
                ? "Atardecer local"
                : sky === "sunrise"
                  ? "Amanecer local"
                  : "Noche local"}
          </div>
        </header>
        <section
          className={`grid gap-3 lg:gap-4 ${
            journeyStarted
              ? "lg:grid-cols-[230px_minmax(0,1fr)_300px]"
              : "lg:grid-cols-[minmax(0,1fr)_300px]"
          }`}
        >
          <div className="order-2 rounded-[2rem] bg-black/5 p-1 shadow-2xl backdrop-blur-sm sm:p-3 lg:order-2">
            <WorldGlobe
              origin={origin}
              destination={destination}
              centerLng={centerLng}
              frameIndex={journeyFrame ? journeyFrame.index : hasManualLocation ? undefined : autoFrame}
              spotlights={spotlights}
              routeFrom={journeyStarted ? previousJourneyCity : undefined}
              routeTo={journeyStarted ? journeyCity : undefined}
              onOpenCity={openCity}
            />
            <div className="mt-9 text-center text-xs text-white/65">
              Pulsa un marcador para abrir la ciudad. El globo se orienta al cambiar de lugar.
            </div>
          </div>
          {journeyStarted && (
            <aside
              aria-label="Tu travesía"
              className="order-3 flex max-h-80 flex-col overflow-hidden bg-transparent p-2 lg:order-1 lg:max-h-[640px]"
            >
              <div className="px-2 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[.16em] text-white/60">
                Tu travesía
              </div>
              <ol ref={journeyListRef} className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.15)_transparent]">
                {sortedCities
                  .slice(0, journeyIndex + 1)
                  .map((city, i) => ({ city, index: i }))
                  .reverse()
                  .map(({ city, index }) => {
                    const active = index === journeyIndex;
                    return (
                      <li key={city.id} className="animate-in fade-in slide-in-from-top-2 duration-500">
                        <button
                          type="button"
                          onClick={() => {
                            setOrigin(null);
                            setDestination(null);
                            setJourneyPlaying(false);
                            setJourneyIndex(index);
                          }}
                          className={`grid w-full grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition ${
                            active ? "bg-white/25 text-white shadow" : "text-white/80 hover:bg-white/10"
                          }`}
                        >
                          <span className="text-[10px] tabular-nums text-white/50">{index + 1}</span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{city.city}</span>
                            <span className="block truncate text-[10px] text-white/55">
                              {city.country} · {visitLabel(city.id)}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
              </ol>
            </aside>
          )}
          <aside className="order-1 space-y-2.5 lg:order-3">
            <button
              type="button"
              disabled={!sortedCities.length}
              onClick={() => {
                if (!journeyStarted) {
                  setOrigin(null);
                  setDestination(null);
                  setOriginText("");
                  setDestinationText("");
                  setGoogleSuggestions([]);
                  setActiveLocationField(null);
                  setLocationStatus("");
                  setJourneyIndex(0);
                  setJourneyStarted(true);
                  setJourneyPlaying(true);
                } else {
                  setJourneyPlaying((playing) => !playing);
                }
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white shadow-lg backdrop-blur transition hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {journeyPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {journeyPlaying ? "Pausar mi travesía" : journeyStarted ? "Continuar mi travesía" : "Mi travesía"}
            </button>
            <label className="flex items-center gap-2 px-1 text-xs text-white/75">
              <input
                type="checkbox"
                checked={registeredCitiesOnly}
                onChange={(event) => {
                  setRegisteredCitiesOnly(event.target.checked);
                  setGoogleSuggestions([]);
                  setActiveLocationField(null);
                  setLocationStatus("");
                }}
                className="h-4 w-4 accent-cyan-400"
              />
              Solo ciudades registradas
            </label>
            <div className="rounded-3xl border border-white/20 bg-black/15 p-3 backdrop-blur-md">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[.16em] text-white/60">
                Dónde estás
              </label>
              <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
                <MapPin className="h-4 w-4 text-emerald-300" />
                <input
                  value={originText}
                  onFocus={() => setActiveLocationField("origin")}
                  onChange={(e) => {
                    const value = e.target.value;
                    stopJourneyForManualLocation();
                    if (registeredCitiesOnly) applyText(value, setOriginText, setOrigin);
                    else {
                      setOriginText(value);
                      setOrigin(null);
                      void searchGoogleLocations(value, "origin");
                    }
                  }}
                  list={registeredCitiesOnly ? "world-city-options" : undefined}
                  placeholder="Ciudad, país"
                  className="min-w-0 flex-1 bg-transparent py-2 text-base text-white outline-none placeholder:text-white/45 sm:text-sm"
                />
                <button
                  type="button"
                  title="Usar mi ubicación"
                  onClick={useCurrentLocation}
                  className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <LocateFixed className="h-4 w-4" />
                </button>
              </div>
              {!registeredCitiesOnly &&
                activeLocationField === "origin" &&
                googleSuggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Ubicaciones de Google Maps para el origen"
                    className="mt-1 overflow-hidden rounded-xl border border-white/15 bg-slate-950/95 shadow-xl"
                  >
                    {googleSuggestions.map((suggestion) => (
                      <button
                        key={suggestion.placeId}
                        type="button"
                        role="option"
                        onPointerDown={(event) => {
                          event.preventDefault();
                          void selectGoogleLocation(suggestion, "origin");
                        }}
                        className="block w-full px-3 py-2 text-left text-xs text-white/90 hover:bg-white/10"
                      >
                        {suggestion.description}
                      </button>
                    ))}
                  </div>
                )}
              <p className="mt-1 text-[11px] leading-snug text-white/50">
                {locationStatus || "Puedes cambiar el punto de partida cuando quieras."}
              </p>
            </div>
            <div className="rounded-3xl border border-white/20 bg-black/15 p-3 backdrop-blur-md">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[.16em] text-white/60">
                A dónde quieres ir
              </label>
              <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
                <Search className="h-4 w-4 text-rose-300" />
                <input
                  value={destinationText}
                  onFocus={() => setActiveLocationField("destination")}
                  onChange={(e) => {
                    const value = e.target.value;
                    stopJourneyForManualLocation();
                    if (registeredCitiesOnly) applyText(value, setDestinationText, setDestination);
                    else {
                      setDestinationText(value);
                      setDestination(null);
                      void searchGoogleLocations(value, "destination");
                    }
                  }}
                  list={registeredCitiesOnly ? "world-city-options" : undefined}
                  placeholder="Busca una ciudad"
                  className="min-w-0 flex-1 bg-transparent py-2 text-base text-white outline-none placeholder:text-white/45 sm:text-sm"
                />
                {destination && (
                  <button
                    type="button"
                    onClick={() => {
                      setDestination(null);
                      setDestinationText("");
                    }}
                  >
                    <X className="h-4 w-4 text-white/60" />
                  </button>
                )}
              </div>
              {!registeredCitiesOnly &&
                activeLocationField === "destination" &&
                googleSuggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Ubicaciones de Google Maps para el destino"
                    className="mt-1 overflow-hidden rounded-xl border border-white/15 bg-slate-950/95 shadow-xl"
                  >
                    {googleSuggestions.map((suggestion) => (
                      <button
                        key={suggestion.placeId}
                        type="button"
                        role="option"
                        onPointerDown={(event) => {
                          event.preventDefault();
                          void selectGoogleLocation(suggestion, "destination");
                        }}
                        className="block w-full px-3 py-2 text-left text-xs text-white/90 hover:bg-white/10"
                      >
                        {suggestion.description}
                      </button>
                    ))}
                  </div>
                )}
              <datalist id="world-city-options">
                {cities.map((city) => (
                  <option key={city.id} value={formatLocation(city)} />
                ))}
              </datalist>
            </div>
            {journeyCity && (
              <div className="overflow-hidden rounded-3xl border border-white/20 bg-black/15 p-2 backdrop-blur-md">
                <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-[.16em] text-white/60">
                  {journeyCity.city} · {journeyCity.country}
                </div>
                {journeyCover ? (
                  <button
                    type="button"
                    onClick={() => cityCovers[journeyCity.id] && setCoverViewerOpen(true)}
                    className="block aspect-[16/9] w-full overflow-hidden rounded-2xl bg-black/20 text-left"
                    aria-label={`Ampliar portada de ${journeyCity.city}`}
                  >
                    {cityCovers[journeyCity.id] ? (
                      <HeicImage
                        storagePath={cityCovers[journeyCity.id]}
                        alt={`Portada de ${journeyCity.city}`}
                        className="h-full w-full object-cover transition hover:scale-[1.02]"
                      />
                    ) : (
                      <img
                        src={journeyCover}
                        alt={`Portada de ${journeyCity.city}`}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>
                ) : (
                  <div className="flex aspect-[16/9] items-center justify-center rounded-2xl bg-white/5 text-xs text-white/45">
                    Esta ciudad no tiene portada
                  </div>
                )}
              </div>
            )}
            <div className="hidden lg:block">{destinationResults}</div>
          </aside>
        </section>
        <div className="mt-4 lg:hidden">{destinationResults}</div>
      </div>
      <WorldCityDialog
        cityId={cityDialogId ?? ""}
        externalCity={externalCityDialog}
        publicMode={!userId}
        open={Boolean(cityDialogId || externalCityDialog)}
        onOpenChange={(open) => {
          if (!open) {
            setCityDialogId(null);
            setExternalCityDialog(null);
          }
        }}
        onOpenCity={() => {
          const point = cities.find((city) => city.id === cityDialogId);
          if (point) openCityPage(point);
        }}
        onOpenTrip={openTrip}
      />
      {journeyCity && cityCovers[journeyCity.id] && (
        <MediaViewerDialog
          items={[{
            id: journeyCity.id,
            kind: "photo",
            storage_path: cityCovers[journeyCity.id],
            caption: journeyCity.city,
          }]}
          selectedId={journeyCity.id}
          open={coverViewerOpen}
          onOpenChange={setCoverViewerOpen}
        />
      )}
    </main>
  );
}
