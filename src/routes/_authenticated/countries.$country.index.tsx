import { createFileRoute, Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { IconAction } from "@/components/IconAction";
import {
  Table2,
  Map as MapIcon,
  ArrowLeft,
  Plane,
  MapPin,
  Landmark,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import { transportEmoji, midpoint, DASHED_POLYLINE } from "@/lib/countries";
import { cityDaysMap, type ProfileLite } from "@/lib/profile-stats";
import { markerIcon, useVisitedCities } from "@/lib/visited-cities";
import { Dialog } from "@/components/ui/dialog";
import { PlaceDetail, type PlaceCard } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/_authenticated/countries/$country/")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.country} · Países · Atlas` },
      {
        name: "description",
        content: `Viajes y ciudades registradas en ${params.country}, en vista de tabla o mapa.`,
      },
      { property: "og:title", content: `${params.country} · Atlas` },
      {
        property: "og:description",
        content: `Viajes y ciudades registradas en ${params.country}.`,
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    countryTab:
      s.countryTab === "cities" ? "cities" : s.countryTab === "places" ? "places" : "trips",
    view: s.view === "table" ? "table" : "map",
  }),
  component: CountryDetail,
});

type City = {
  id: string;
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
  dias?: number | null;
};
type CountryPlace = {
  id: string;
  name: string;
  description: string | null;
  relevance: "imprescindible" | "muy_interesante" | "interesante" | null;
  rating: number | null;
  visited: boolean | null;
  lat: number | null;
  lng: number | null;
  city_id: string;
};

export function CountryDetail({ publicMode = false }: { publicMode?: boolean } = {}) {
  const { country = "" } = useParams({ strict: false }) as { country?: string };
  const { countryTab = "trips", view: searchView = "map" } = useSearch({ strict: false }) as {
    countryTab?: "trips" | "cities" | "places";
    view?: "table" | "map";
  };
  const navigate = useNavigate();
  const view = searchView;

  const { data: cities } = useQuery({
    queryKey: ["country-cities", country, publicMode],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      let query = supabase
        .from("cities")
        .select("id,name,country,lat,lng,dias")
        .eq("country", country);
      if (publicMode) query = query.eq("visibility", "public");
      else {
        if (!user) return [];
        query = query.eq("user_id", user.id);
      }
      return (await query).data ?? ([] as City[]);
    },
  });

  const cityIds = useMemo(() => (cities ?? []).map((city) => city.id), [cities]);
  const { data: countryPlaces } = useQuery({
    queryKey: ["country-places", country, cityIds, publicMode],
    enabled: cityIds.length > 0,
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if ((!publicMode && !user) || !cityIds.length) return [];
      let query = supabase
        .from("places")
        .select("id,name,description,relevance,rating,visited,lat,lng,city_id")
        .in("city_id", cityIds)
        .in("relevance", ["imprescindible", "muy_interesante", "interesante"])
        .order("rating", { ascending: false, nullsFirst: false })
        .order("name");
      query = publicMode ? query.eq("visibility", "public") : query.eq("user_id", user!.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as CountryPlace[];
    },
  });

  const countryPlaceIds = useMemo(
    () => (countryPlaces ?? []).map((place) => place.id),
    [countryPlaces],
  );
  const { data: countryPlaceMedia } = useQuery({
    queryKey: ["country-place-media", country, countryPlaceIds, publicMode],
    enabled: countryPlaceIds.length > 0,
    queryFn: async () => {
      const [photos, embeds] = await Promise.all([
        (publicMode
          ? supabase
              .from("photos")
              .select("id,storage_path,caption,is_favorite,created_at,site_id")
              .eq("visibility", "public")
          : supabase.from("photos").select("id,storage_path,caption,is_favorite,created_at,site_id")
        )
          .eq("site_type", "place")
          .in("site_id", countryPlaceIds),
        (publicMode
          ? supabase
              .from("instagram_embeds")
              .select("id,url,caption,is_favorite,created_at,site_id")
              .eq("visibility", "public")
          : supabase
              .from("instagram_embeds")
              .select("id,url,caption,is_favorite,created_at,site_id")
        )
          .eq("site_type", "place")
          .in("site_id", countryPlaceIds),
      ]);
      if (photos.error) throw photos.error;
      if (embeds.error) throw embeds.error;
      const mediaByPlace = new Map<string, any>();
      const chooseNewest = (items: any[]) =>
        [...items].sort(
          (a, b) =>
            Number(b.is_favorite) - Number(a.is_favorite) ||
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        )[0];
      for (const placeId of countryPlaceIds) {
        const placePhotos = (photos.data ?? [])
          .filter((photo: any) => photo.site_id === placeId)
          .map((photo: any) => ({ ...photo, kind: "photo" as const }));
        const placeEmbeds = (embeds.data ?? [])
          .filter((embed: any) => embed.site_id === placeId)
          .map((embed: any) => ({ ...embed, kind: "instagram" as const }));
        mediaByPlace.set(placeId, chooseNewest(placePhotos) ?? chooseNewest(placeEmbeds) ?? null);
      }
      return mediaByPlace;
    },
  });

  const { data: allCities } = useQuery({
    queryKey: ["all-cities-days", publicMode],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!publicMode && !user) return [];
      let query = supabase.from("cities").select("id,name,country,dias");
      query = publicMode ? query.eq("visibility", "public") : query.eq("user_id", user!.id);
      return ((await query).data ?? []) as any[];
    },
  });

  const { data: profile } = useQuery({
    queryKey: ["profile-basics", publicMode],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (publicMode || !user) return null;
      return (
        await supabase
          .from("profiles")
          .select("birth_date,birth_city,residence_city,residence_country,residence_records")
          .eq("id", user.id)
          .maybeSingle()
      ).data as ProfileLite | null;
    },
  });

  const { data: trips } = useQuery({
    queryKey: ["country-trips", country, publicMode],
    enabled: !!country,
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!publicMode && !user) return [];

      let query = supabase
        .from("trips")
        .select("id,name,status,start_date,end_date,countries,medio_transporte_principal")
        .contains("countries", [country])
        .order("start_date", { ascending: true });
      query = publicMode ? query.eq("visibility", "public") : query.eq("user_id", user!.id);
      const { data } = await query;

      return (data ?? []) as any[];
    },
  });

  const tripIds = useMemo(() => (trips ?? []).map((t: any) => t.id), [trips]);

  const { data: legs } = useQuery({
    enabled: tripIds.length > 0,
    queryKey: ["country-trip-legs", tripIds],
    queryFn: async () => {
      const { data: tc } = await supabase
        .from("trip_cities")
        .select("trip_id,position,cities:city_id(id,name,country,lat,lng)")
        .in("trip_id", tripIds)
        .order("position");
      const { data: tr } = await supabase
        .from("transports")
        .select("trip_id,orden,tipo_transporte,nombre_ciudad_origen,nombre_ciudad_destino")
        .in("trip_id", tripIds);
      return { tc: (tc ?? []) as any[], tr: (tr ?? []) as any[] };
    },
  });

  const setCountryTab = (next: "trips" | "cities" | "places") => {
    navigate({
      to: (publicMode ? "/explore/countries/$country" : "/countries/$country"),
      params: { country },
      search: { countryTab: next, view },
    });
  };

  const setCountryView = (next: "table" | "map") => {
    navigate({
      to: (publicMode ? "/explore/countries/$country" : "/countries/$country"),
      params: { country },
      search: { countryTab, view: next },
      replace: true,
    });
  };

  return (
    <div className="container mx-auto space-y-6 px-6 pb-8 pt-0">
      <Link
        to={(publicMode ? "/explore/countries" : "/countries")}
        search={{ view }}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {publicMode ? "Países públicos" : "Países visitados"}
      </Link>

      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-3xl font-bold">{country}</h1>
          <p className="text-sm text-muted-foreground">
            {(trips ?? []).length} viajes · {(cities ?? []).length} ciudades
          </p>
        </div>
        <div className="inline-flex shrink-0 rounded-md border border-input p-0.5">
          <IconAction
            icon={Table2}
            label="Vista tabla"
            labelFrom="lg"
            variant="ghost"
            active={view === "table"}
            onClick={() => setCountryView("table")}
            className={view === "table" ? "bg-secondary text-foreground" : ""}
          />
          <IconAction
            icon={MapIcon}
            label="Vista mapa"
            labelFrom="lg"
            variant="ghost"
            active={view === "map"}
            onClick={() => setCountryView("map")}
            className={view === "map" ? "bg-secondary text-foreground" : ""}
          />
        </div>
      </header>

      <div className="inline-flex rounded-md border border-input p-0.5">
        <IconAction
          icon={Plane}
          label="Viajes"
          labelFrom="lg"
          variant="ghost"
          active={countryTab === "trips"}
          onClick={() => setCountryTab("trips")}
          className={countryTab === "trips" ? "bg-secondary text-foreground" : ""}
        />
        <IconAction
          icon={MapPin}
          label="Ciudades"
          labelFrom="lg"
          variant="ghost"
          active={countryTab === "cities"}
          onClick={() => setCountryTab("cities")}
          className={countryTab === "cities" ? "bg-secondary text-foreground" : ""}
        />
        <IconAction
          icon={Landmark}
          label="Lugares"
          labelFrom="lg"
          variant="ghost"
          active={countryTab === "places"}
          onClick={() => setCountryTab("places")}
          className={countryTab === "places" ? "bg-secondary text-foreground" : ""}
        />
      </div>

      {countryTab === "places" ? (
        <CountryPlaces
          country={country}
          cities={cities ?? []}
          places={countryPlaces ?? []}
          mediaByPlace={countryPlaceMedia ?? new Map()}
          view={view}
          publicMode={publicMode}
        />
      ) : countryTab === "cities" ? (
        view === "table" ? (
          <CitiesTable
            country={country}
            cities={cities ?? []}
            allCities={allCities ?? []}
            profile={profile ?? undefined}
            view={view}
            publicMode={publicMode}
          />
        ) : (
          <CitiesMap country={country} cities={cities ?? []} view={view} publicMode={publicMode} />
        )
      ) : view === "table" ? (
        <TripsTable country={country} trips={trips ?? []} publicMode={publicMode} />
      ) : (
        <TripsMap trips={trips ?? []} legs={legs} />
      )}
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  planned: "Planificado",
  ongoing: "En curso",
  finished: "Finalizado",
};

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
  filipinas: "ph",
  francia: "fr",
  grecia: "gr",
  guatemala: "gt",
  hungria: "hu",
  india: "in",
  indonesia: "id",
  irlanda: "ie",
  islandia: "is",
  italia: "it",
  japon: "jp",
  jordania: "jo",
  malasia: "my",
  marruecos: "ma",
  mexico: "mx",
  nicaragua: "ni",
  noruega: "no",
  nuevazelanda: "nz",
  panama: "pa",
  paisesbajos: "nl",
  peru: "pe",
  polonia: "pl",
  portugal: "pt",
  reinounido: "gb",
  republicacheca: "cz",
  republicadominicana: "do",
  rumania: "ro",
  rusia: "ru",
  singapur: "sg",
  sudafrica: "za",
  suecia: "se",
  suiza: "ch",
  tailandia: "th",
  turquia: "tr",
  ucrania: "ua",
  uruguay: "uy",
  vietnam: "vn",
};

function countryFlagUrl(country?: string | null) {
  const key = (country ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "");
  const code = COUNTRY_CODES[key];
  return code ? `https://flagcdn.com/w80/${code}.png` : null;
}

function TripsTable({
  country,
  trips,
  publicMode = false,
}: {
  country: string;
  trips: any[];
  publicMode?: boolean;
}) {
  if (!trips.length) return <Empty text="No hay viajes en este país." />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="p-3">Viaje</th>
            <th className="p-3">Estado</th>
            <th className="p-3">Fechas</th>
          </tr>
        </thead>
        <tbody>
          {trips.map((t) => (
            <tr key={t.id} className="border-t border-border/60 hover:bg-secondary/40">
              <td className="p-3 font-medium">
                <Link
                  to={(publicMode ? "/explore/trips/$id" : "/trips/$id")}
                  params={{ id: t.id }}
                  className="inline-flex items-center gap-2 hover:text-primary"
                >
                  {countryFlagUrl(country) ? (
                    <img
                      src={countryFlagUrl(country)!}
                      alt={`Bandera de ${country}`}
                      className="h-4 w-6 rounded-sm object-cover shadow-sm"
                    />
                  ) : null}
                  <span>{t.name}</span>
                </Link>
              </td>
              <td className="p-3">{STATUS_LABEL[t.status] ?? t.status}</td>
              <td className="p-3 text-muted-foreground">
                {t.start_date ? new Date(t.start_date).toLocaleDateString() : "—"}
                {t.end_date ? ` → ${new Date(t.end_date).toLocaleDateString()}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CitiesTable({
  country,
  cities,
  allCities,
  profile,
  view,
  publicMode = false,
}: {
  country: string;
  cities: City[];
  allCities: any[];
  profile?: ProfileLite;
  view: "table" | "map";
  publicMode?: boolean;
}) {
  if (!cities.length) return <Empty text="No hay ciudades registradas en este país." />;
  const dayMap = cityDaysMap(
    allCities.map((c) => ({ id: c.id, name: c.name, country: c.country, dias: c.dias })),
    profile,
  );
  const cityRows = publicMode
    ? [...
        cities.reduce((grouped, city) => {
          const key = city.name
            .trim()
            .toLocaleLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
          const current = grouped.get(key);
          const days = dayMap.get(city.id) ?? 0;
          if (current) current.days += days;
          else grouped.set(key, { city, days });
          return grouped;
        }, new Map<string, { city: City; days: number }>()).values()
      ].sort((a, b) => b.days - a.days || a.city.name.localeCompare(b.city.name, "es"))
    : cities
        .map((city) => ({ city, days: dayMap.get(city.id) ?? 0 }))
        .sort((a, b) => b.days - a.days || a.city.name.localeCompare(b.city.name, "es"));
  const totalDays = cityRows.reduce((sum, row) => sum + row.days, 0);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-2 py-2">Ciudad</th>
            <th className="w-24 px-2 py-2 text-right">Días</th>
            <th className="w-20 px-2 py-2 text-right">%</th>
            <th className="w-24 px-2 py-2 text-right"></th>
          </tr>
        </thead>

        <tbody>
          {cityRows.map(({ city: c, days }) => (
            <CityRow
              key={c.id}
              country={country}
              city={c}
              days={days}
              percentage={totalDays > 0 ? (days / totalDays) * 100 : null}
              view={view}
              publicMode={publicMode}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CityRow({
  country,
  city: c,
  days,
  percentage,
  view,
  publicMode = false,
}: {
  country: string;
  city: City;
  days: number;
  percentage: number | null;
  view: "table" | "map";
  publicMode?: boolean;
}) {
  const navigate = useNavigate();

  const cityId = typeof c.id === "string" ? c.id.trim() : String(c.id ?? "");

  if (!cityId) {
    console.error("CityRow: ciudad sin ID válido", {
      city: c,
      country,
    });

    return null;
  }

  const cityName = c.name ?? "";

  return (
    <tr
      className="cursor-pointer border-t border-border/60 hover:bg-secondary/40"
      onClick={() => {
        console.log("OPEN CITY", {
          cityId,
          cityName,
          country,
        });

        navigate({
          to: (publicMode
            ? "/explore/countries/$country/cities/$cityId"
            : "/countries/$country/cities/$cityId"),
          params: { country, cityId },
          search: { tab: "sites", view },
        });
      }}
    >
      <td className="px-2 py-2 font-medium">
        <span className="inline-flex items-center gap-2">
          {countryFlagUrl(c.country ?? country) ? (
            <img
              src={countryFlagUrl(c.country ?? country)!}
              alt={`Bandera de ${c.country ?? country}`}
              className="h-4 w-6 rounded-sm object-cover shadow-sm"
            />
          ) : null}
          <span>{cityName}</span>
        </span>
      </td>

      <td className="w-24 px-2 py-2 text-right tabular-nums">
        {days ? days.toLocaleString() : "—"}
      </td>

      <td className="w-20 px-2 py-2 text-right tabular-nums text-muted-foreground">
        {percentage == null || !days
          ? "-"
          : `${percentage.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`}
      </td>

      <td className="w-24 px-2 py-2 text-right">
        <div className="inline-flex items-center gap-0.5">
          {/* SITES */}

          <Link
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              navigate({
                to: (publicMode
                  ? "/explore/countries/$country/cities/$cityId"
                  : "/countries/$country/cities/$cityId"),
                params: { country, cityId },
                search: { tab: "sites", view },
              });
            }}
            to={
              (publicMode
                ? "/explore/countries/$country/cities/$cityId"
                : "/countries/$country/cities/$cityId")
            }
            params={{
              country,
              cityId,
            }}
            search={
              {
                tab: "sites",
                view,
                city: cityId,
                cityName,
                ts: Date.now(),
              } as any
            }
            title="Lugares, hoteles y restaurantes"
            aria-label="Sitios"
            className="rounded-md p-1 text-primary hover:bg-secondary"
          >
            <Landmark className="h-4 w-4" />
          </Link>

          {/* GALLERY */}

          <Link
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              navigate({
                to: (publicMode ? "/explore/gallery" : "/gallery"),
                search: { city: cityId, cityName, ts: Date.now() } as any,
              });
            }}
            to={(publicMode ? "/explore/gallery" : "/gallery")}
            search={
              {
                city: cityId,
                cityName,
                ts: Date.now(),
              } as any
            }
            title="Galería de fotos de la ciudad"
            aria-label="Galería"
            className="rounded-md p-1 text-primary hover:bg-secondary"
          >
            <ImageIcon className="h-4 w-4" />
          </Link>

          {/* MAP */}

          <Link
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              navigate({
                to: (publicMode ? "/explore/map" : "/map"),
                search: { city: cityId, cityName, ts: Date.now() } as any,
              });
            }}
            to={(publicMode ? "/explore/map" : "/map")}
            search={
              {
                city: cityId,
                cityName,
                ts: Date.now(),
              } as any
            }
            title="Ver en el mapa"
            aria-label="Mapa"
            className="rounded-md p-1 text-primary hover:bg-secondary"
          >
            <MapIcon className="h-4 w-4" />
          </Link>
        </div>
      </td>
    </tr>
  );
}

const PLACE_CATEGORY_LABELS: Record<string, string> = {
  imprescindible: "Imprescindibles",
  muy_interesante: "Muy interesantes",
  interesante: "Interesantes",
};

const PLACE_CATEGORY_ORDER = ["imprescindible", "muy_interesante", "interesante"];

function CountryPlaces({
  country,
  cities,
  places,
  mediaByPlace,
  view,
  publicMode = false,
}: {
  country: string;
  cities: City[];
  places: CountryPlace[];
  mediaByPlace: Map<string, any>;
  view: "table" | "map";
  publicMode?: boolean;
}) {
  const [selected, setSelected] = useState<PlaceCard | null>(null);
  const [categories, setCategories] = useState<Set<string>>(() => new Set(["imprescindible"]));
  const cityMap = useMemo(() => new Map(cities.map((city) => [city.id, city])), [cities]);
  const visiblePlaces = useMemo(
    () =>
      places
        .filter((place) => categories.has(place.relevance ?? ""))
        .sort(
          (a, b) =>
            Number(b.rating ?? 0) - Number(a.rating ?? 0) ||
            PLACE_CATEGORY_ORDER.indexOf(a.relevance ?? "") -
              PLACE_CATEGORY_ORDER.indexOf(b.relevance ?? "") ||
            a.name.localeCompare(b.name),
        ),
    [places, categories],
  );
  const toggleCategory = (category: string) =>
    setCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  const openPlace = useCallback(
    (place: CountryPlace) => {
      const city = cityMap.get(place.city_id);
      if (!city) return;
      setSelected({
        place,
        city: {
          id: city.id,
          name: city.name,
          country: city.country ?? country,
          lat: city.lat,
          lng: city.lng,
        },
        trips: [],
        media: mediaByPlace.get(place.id) ?? null,
        mediaItems: mediaByPlace.get(place.id) ? [mediaByPlace.get(place.id)] : [],
        year: null,
      });
    },
    [cityMap, country, mediaByPlace],
  );
  const filterBar = (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-3 text-sm">
      {PLACE_CATEGORY_ORDER.map((category) => (
        <label key={category} className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={categories.has(category)}
            onChange={() => toggleCategory(category)}
          />
          {PLACE_CATEGORY_LABELS[category]}
        </label>
      ))}
    </div>
  );

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-2xl font-semibold">Lugares de {country}</h2>
        <p className="text-sm text-muted-foreground">
          {visiblePlaces.length} lugares seleccionados, ordenados por valoración.
        </p>
      </div>
      {filterBar}
      {visiblePlaces.length === 0 ? (
        <Empty text="No hay lugares para las categorías seleccionadas." />
      ) : view === "table" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="w-12 p-3" aria-label="Tipo" />
                <th className="p-3">Nombre</th>
                <th className="p-3">Descripción</th>
                <th className="p-3">Categoría</th>
                <th className="p-3 text-right">Valoración</th>
              </tr>
            </thead>
            <tbody>
              {visiblePlaces.map((place) => {
                const city = cityMap.get(place.city_id);
                return (
                  <tr key={place.id} className="border-t border-border/60 hover:bg-secondary/40">
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => openPlace(place)}
                        title={`Ver ${place.name}`}
                        aria-label={`Ver ${place.name}`}
                        className="inline-flex rounded-md p-1 text-primary hover:bg-secondary"
                      >
                        <Landmark className="h-5 w-5" />
                      </button>
                    </td>
                    <td className="p-3 font-medium">
                      <button
                        type="button"
                        onClick={() => openPlace(place)}
                        className="text-left hover:text-primary"
                      >
                        {place.name}
                      </button>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {city?.name ?? ""}
                      </span>
                    </td>
                    <td className="max-w-xl p-3 text-muted-foreground">
                      {place.description || "-"}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {PLACE_CATEGORY_LABELS[place.relevance ?? ""] ?? ""}
                    </td>
                    <td className="p-3 text-right tabular-nums">{place.rating ?? "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <CountryPlacesMap places={visiblePlaces} onOpen={openPlace} />
      )}
      {view === "map" ? (
        <p className="text-xs text-muted-foreground">
          Rojo: visitado · Azul: pendiente de visitar. Pulsa un marcador para abrir el detalle.
        </p>
      ) : null}
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        {selected ? (
          <PlaceDetail
            card={selected}
            publicMode={publicMode}
            cityPath={publicMode ? "/explore/cities/$id" : "/cities/$id"}
            tripPath={(id) => (publicMode ? `/explore/trips/${id}` : `/trips/${id}`)}
            galleryPath={publicMode ? "/explore/gallery" : "/gallery"}
          />
        ) : null}
      </Dialog>
    </section>
  );
}

function CountryPlacesMap({
  places,
  onOpen,
}: {
  places: CountryPlace[];
  onOpen: (place: CountryPlace) => void;
}) {
  const { ref, error, isFullscreen, setIsFullscreen } = useGoogleMap(
    (g, map) => {
      const bounds = new g.maps.LatLngBounds();
      places
        .filter((place) => place.lat != null && place.lng != null)
        .forEach((place) => {
          const position = { lat: Number(place.lat), lng: Number(place.lng) };
          const marker = new g.maps.Marker({
            map,
            position,
            title: place.name,
            icon: {
              path: g.maps.SymbolPath.CIRCLE,
              scale: 8,
              fillColor: place.visited ? "#dc2626" : "#2563eb",
              fillOpacity: 0.95,
              strokeColor: "#fff",
              strokeWeight: 2,
            },
          });
          marker.addListener("click", () => onOpen(place));
          bounds.extend(position);
        });
      if (!bounds.isEmpty()) map.fitBounds(bounds);
    },
    [places, onOpen],
  );
  if (error) return <Empty text={error} />;
  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
      <FullscreenMapButton
        isFullscreen={isFullscreen}
        onToggle={() => setIsFullscreen((value) => !value)}
      />
      <div
        ref={ref}
        className={
          isFullscreen
            ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border sm:h-[calc(100dvh-2rem)]"
            : "h-[70vh] w-full overflow-hidden rounded-2xl border border-border"
        }
      />
    </div>
  );
}

function useGoogleMap(draw: (g: any, map: any) => void, deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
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
          zoom: 4,
          center: { lat: 40, lng: 0 },
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        (ref.current as any).__atlasMap = map;
        draw(g, map);
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const map = ref.current && (ref.current as any).__atlasMap;
      if (isFullscreen && map && (window as any).google?.maps?.event)
        (window as any).google.maps.event.trigger(map, "resize");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFullscreen]);
  return { ref, error, isFullscreen, setIsFullscreen };
}

function FullscreenMapButton({
  isFullscreen,
  onToggle,
}: {
  isFullscreen: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
      title={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
      className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
    >
      {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
    </button>
  );
}

function CitiesMap({
  country,
  cities,
  view,
  publicMode = false,
}: {
  country: string;
  cities: City[];
  view: "table" | "map";
  publicMode?: boolean;
}) {
  const navigate = useNavigate();
  const { data: visited } = useVisitedCities();
  const { ref, error, isFullscreen, setIsFullscreen } = useGoogleMap(
    (g, map) => {
      const bounds = new g.maps.LatLngBounds();
      cities
        .filter((c) => c.lat != null && c.lng != null)
        .forEach((c) => {
          const pos = { lat: Number(c.lat), lng: Number(c.lng) };
          const m = new g.maps.Marker({
            map,
            position: pos,
            title: c.name,
            icon: markerIcon(!!visited?.has(c.id)),
          });
          m.addListener("click", () =>
            navigate({
              to: (publicMode
                ? "/explore/countries/$country/cities/$cityId"
                : "/countries/$country/cities/$cityId"),
              params: { country, cityId: c.id },
              search: { tab: "sites", view },
            }),
          );
          bounds.extend(pos);
        });
      if (!bounds.isEmpty()) map.fitBounds(bounds);
    },
    [cities, country, visited, view],
  );
  if (error) return <Empty text={error} />;
  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
      <FullscreenMapButton
        isFullscreen={isFullscreen}
        onToggle={() => setIsFullscreen((value) => !value)}
      />
      <div
        ref={ref}
        className={
          isFullscreen
            ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border sm:h-[calc(100dvh-2rem)]"
            : "h-[70vh] w-full overflow-hidden rounded-2xl border border-border"
        }
      />
    </div>
  );
}

function TripsMap({ trips, legs }: { trips: any[]; legs?: { tc: any[]; tr: any[] } }) {
  const { ref, error, isFullscreen, setIsFullscreen } = useGoogleMap(
    (g, map) => {
      const bounds = new g.maps.LatLngBounds();
      const byTrip = new Map<string, any[]>();
      for (const r of legs?.tc ?? []) {
        if (!r.cities?.lat || !r.cities?.lng) continue;
        const arr = byTrip.get(r.trip_id) ?? [];
        arr.push(r);
        byTrip.set(r.trip_id, arr);
      }
      for (const t of trips) {
        const stops = (byTrip.get(t.id) ?? []).sort((a, b) => a.position - b.position);
        const path = stops.map((s) => ({ lat: Number(s.cities.lat), lng: Number(s.cities.lng) }));
        path.forEach((p, i) => {
          bounds.extend(p);
          new g.maps.Marker({
            map,
            position: p,
            title: `${t.name} · ${stops[i].cities.name}`,
            label: String(i + 1),
          });
        });
        if (path.length > 1) {
          new g.maps.Polyline({ map, path, strokeColor: "#c2410c", ...DASHED_POLYLINE });
          for (let i = 0; i < path.length - 1; i++) {
            const from = stops[i].cities.name;
            const to = stops[i + 1].cities.name;
            const leg = (legs?.tr ?? []).find(
              (x) =>
                x.trip_id === t.id &&
                x.nombre_ciudad_origen === from &&
                x.nombre_ciudad_destino === to,
            );
            const mid = midpoint(path[i], path[i + 1]);
            new g.maps.Marker({
              map,
              position: mid,
              label: {
                text: transportEmoji(leg?.tipo_transporte, t.medio_transporte_principal),
                fontSize: "18px",
              },
              icon: { path: g.maps.SymbolPath.CIRCLE, scale: 0, fillOpacity: 0, strokeOpacity: 0 },
              title: `${from} → ${to}`,
            });
          }
        }
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds);
    },
    [trips, legs],
  );
  if (error) return <Empty text={error} />;
  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
      <FullscreenMapButton
        isFullscreen={isFullscreen}
        onToggle={() => setIsFullscreen((value) => !value)}
      />
      <div
        ref={ref}
        className={
          isFullscreen
            ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border sm:h-[calc(100dvh-2rem)]"
            : "h-[70vh] w-full overflow-hidden rounded-2xl border border-border"
        }
      />
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
