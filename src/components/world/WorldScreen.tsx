import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LocateFixed, MapPin, Moon, Navigation, Search, Sun, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import globe1 from "@/assets/world/world-1.png";
import globe2 from "@/assets/world/world-2.png";
import globe3 from "@/assets/world/world-3.png";
import globe4 from "@/assets/world/world-4.png";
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
};

type CityRow = LocationPoint & { id: string; user_id?: string; visibility?: string };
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

const knownLocationCoordinates = [
  {
    aliases: ["rambla", "la rambla"],
    countries: ["espana", "spain"],
    city: "La Rambla",
    country: "España",
    lat: 37.6076,
    lng: -4.73962,
  },
];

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

function correctKnownCoordinates<T extends LocationPoint>(point: T): T {
  const city = normalize(point.city);
  const country = normalize(point.country);
  const correction = knownLocationCoordinates.find(
    (item) => item.aliases.includes(city) && item.countries.includes(country),
  );
  return correction
    ? ({
        ...point,
        city: correction.city,
        country: correction.country,
        lat: correction.lat,
        lng: correction.lng,
      } as T)
    : point;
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
  const known = knownLocationCoordinates.find(
    (item) =>
      item.aliases.some((alias) => q.includes(alias)) &&
      item.countries.some((country) => q.includes(country)),
  );
  if (known) {
    const cityMatch =
      match ??
      cities.find(
        (city) =>
          known.aliases.includes(normalize(city.city)) &&
          known.countries.includes(normalize(city.country)),
      );
    return correctKnownCoordinates({
      ...(cityMatch ?? { id: undefined }),
      city: cityMatch?.city ?? known.city,
      country: cityMatch?.country ?? known.country,
      lat: known.lat,
      lng: known.lng,
    } as CityRow);
  }
  return match ? correctKnownCoordinates(match) : null;
}

function markerPosition(point: LocationPoint | null, centerLng: number, centerLat: number) {
  if (!point) return null;
  const cityName = normalize(point.city);
  const visualLng = cityName.includes("rambla") ? point.lng - 4 : point.lng;
  const visualLat = cityName.includes("cairo") ? point.lat - 2.5 : point.lat;
  let delta = visualLng - centerLng;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  const latitude = (visualLat * Math.PI) / 180;
  const latitudeCenter = (centerLat * Math.PI) / 180;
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
    left: `${50 + x * 45}%`,
    top: `${50 - y * 44}%`,
    x: 50 + x * 45,
    y: 50 - y * 44,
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

function globeFrame(centerLng: number) {
  if (centerLng < -45) return { index: 1, centerLng: -80, centerLat: 12 };
  if (centerLng < 45) return { index: 0, centerLng: 10, centerLat: 0 };
  if (centerLng < 135) return { index: 2, centerLng: 105, centerLat: 15 };
  return { index: 3, centerLng: 10, centerLat: 0 };
}

function WorldGlobe({
  origin,
  destination,
  centerLng,
  onOpenCity,
}: {
  origin: LocationPoint | null;
  destination: LocationPoint | null;
  centerLng: number;
  onOpenCity: (point: LocationPoint) => void;
}) {
  const globeFrames = [globe1, globe2, globe3, globe4];
  const frame = globeFrame(centerLng);
  const originPosition = markerPosition(origin, frame.centerLng, frame.centerLat);
  const destinationPosition = markerPosition(destination, frame.centerLng, frame.centerLat);
  const distance = distanceInKm(origin, destination);
  return (
    <div className="relative mx-auto aspect-square w-[min(78vw,680px)] min-w-[280px] max-w-[680px]">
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
        {originPosition &&
          destinationPosition &&
          !originPosition.hidden &&
          !destinationPosition.hidden && (
            <svg
              className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line
                x1={originPosition.x}
                y1={originPosition.y}
                x2={destinationPosition.x}
                y2={destinationPosition.y}
                stroke="rgba(255,255,255,.9)"
                strokeDasharray="1.5 1.5"
                strokeWidth=".45"
                vectorEffect="non-scaling-stroke"
              />
              {distance !== null && (
                <g
                  transform={`translate(${(originPosition.x + destinationPosition.x) / 2} ${(originPosition.y + destinationPosition.y) / 2})`}
                >
                  <rect x="-11" y="-4" width="22" height="7" rx="2" fill="rgba(4,18,36,.78)" />
                  <text x="0" y=".8" fill="white" fontSize="3.4" textAnchor="middle">
                    {distance.toLocaleString("es-ES")} km
                  </text>
                </g>
              )}
            </svg>
          )}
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
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-[-2.2rem] text-center text-xs uppercase tracking-[.22em] text-white/60">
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
      className="group flex min-h-24 flex-1 items-center gap-3 rounded-2xl border border-white/20 bg-white/10 p-4 text-left backdrop-blur transition hover:-translate-y-1 hover:bg-white/20 disabled:cursor-default"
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

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);
  const { data: cities = [] } = useQuery<CityRow[]>({
    queryKey: ["world-cities", userId],
    queryFn: async () => {
      let q = supabase
        .from("cities")
        .select("id,name,country,lat,lng,user_id,visibility")
        .not("lat", "is", null)
        .not("lng", "is", null);
      if (userId) q = q.eq("user_id", userId);
      else q = q.eq("visibility", "public");
      const { data, error } = await q.order("name").limit(2000);
      if (error) throw error;
      return (data ?? []).map((row) =>
        correctKnownCoordinates({ ...row, city: row.name } as CityRow),
      );
    },
  });
  const { data: profile } = useQuery({
    queryKey: ["world-profile", userId],
    enabled: !!userId,
    queryFn: async () =>
      (
        await supabase
          .from("profiles")
          .select("residence_city,residence_country")
          .eq("id", userId!)
          .maybeSingle()
      ).data,
  });
  useEffect(() => {
    if (origin || cities.length === 0) return;
    const fallback = profile?.residence_city
      ? cities.find(
          (city) =>
            normalize(city.city) === normalize(String(profile.residence_city)) &&
            normalize(city.country) === normalize(String(profile.residence_country ?? "")),
        )
      : null;
    if (fallback) {
      setOrigin(fallback);
      setOriginText(formatLocation(fallback));
      return;
    }
    setLocationStatus("Indica una ciudad o permite usar tu ubicación");
  }, [cities, profile, origin]);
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
        .eq("relevance", "imprescindible");
      if (userId) q = q.eq("user_id", userId);
      else q = q.eq("visibility", "public");
      return ((await q.order("rating", { ascending: false }).order("name")).data ??
        []) as PlaceRow[];
    },
  });
  const sky = skyMode(destination?.lng ?? origin?.lng ?? 0);
  const centerLng = destination?.lng ?? origin?.lng ?? 0;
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
  return (
    <main
      className="min-h-screen overflow-hidden bg-cover bg-center bg-no-repeat text-white transition-colors duration-1000"
      style={{
        backgroundImage: `linear-gradient(180deg, rgba(5, 15, 30, .25), rgba(5, 15, 30, .58)), url(${skyImage})`,
      }}
    >
      <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,.14),transparent_35%),linear-gradient(180deg,transparent,rgba(0,0,0,.28))]" />
      <SiteHeader />
      <div className="relative z-10 mx-auto max-w-[1500px] px-4 pb-12 pt-24 sm:px-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[.26em] text-white/65">Atlas · horizonte</p>
            <h1 className="font-display text-3xl font-bold sm:text-5xl">Tu mundo, de un vistazo</h1>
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
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="order-2 rounded-[2rem] bg-black/5 p-4 shadow-2xl backdrop-blur-sm sm:p-8 lg:order-1">
            <WorldGlobe
              origin={origin}
              destination={destination}
              centerLng={centerLng}
              onOpenCity={openCity}
            />
            <div className="mt-10 text-center text-sm text-white/65">
              Pulsa un marcador para abrir la ciudad. El globo se orienta al cambiar de lugar.
            </div>
          </div>
          <aside className="order-1 space-y-4 lg:order-2">
            <div className="rounded-3xl border border-white/20 bg-black/15 p-4 backdrop-blur-md">
              <label className="mb-2 block text-[10px] font-semibold uppercase tracking-[.18em] text-white/60">
                Dónde estás
              </label>
              <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
                <MapPin className="h-4 w-4 text-emerald-300" />
                <input
                  value={originText}
                  onChange={(e) => applyText(e.target.value, setOriginText, setOrigin)}
                  list="world-city-options"
                  placeholder="Ciudad, país"
                  className="min-w-0 flex-1 bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/45"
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
              <p className="mt-2 text-xs text-white/50">
                {locationStatus || "Puedes cambiar el punto de partida cuando quieras."}
              </p>
            </div>
            <div className="rounded-3xl border border-white/20 bg-black/15 p-4 backdrop-blur-md">
              <label className="mb-2 block text-[10px] font-semibold uppercase tracking-[.18em] text-white/60">
                A dónde quieres ir
              </label>
              <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
                <Search className="h-4 w-4 text-rose-300" />
                <input
                  value={destinationText}
                  onChange={(e) => applyText(e.target.value, setDestinationText, setDestination)}
                  list="world-city-options"
                  placeholder="Busca una ciudad"
                  className="min-w-0 flex-1 bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/45"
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
              <datalist id="world-city-options">
                {cities.map((city) => (
                  <option key={city.id} value={formatLocation(city)} />
                ))}
              </datalist>
            </div>
            {destinationCity && (
              <div className="space-y-3">
                <p className="px-1 text-xs uppercase tracking-[.18em] text-white/55">
                  {destinationCity.city} · {destinationCity.country}
                </p>
                <InfoCard
                  icon={<MapPin className="h-4 w-4" />}
                  label="Ciudad"
                  value="Ver la ciudad"
                  onClick={() => openCity(destinationCity)}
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
            )}
          </aside>
        </section>
      </div>
    </main>
  );
}
