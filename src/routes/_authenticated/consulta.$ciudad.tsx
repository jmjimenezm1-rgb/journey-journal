import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_PLACE_CATEGORY } from "@/lib/place-categories";
import { Loader2, Sparkles, Search, MapPin, UtensilsCrossed, Route as RouteIcon, ExternalLink, Phone, Globe, BookmarkPlus } from "lucide-react";
import { AIManagerProvider, useAIManager } from "@/lib/ai-manager/store";
import {
  CITY_QUERIES,
  fallbackPromptFor,
  extractHiddenJson,
  placesFromJson,
  zonesFromResponse,
  MAP_JSON_INSTRUCTION,
  PRECISE_LOCATION_INSTRUCTION,
  ZONES_MODULE,
  CUISINE_OPTIONS,
  type CityQuery,
} from "@/lib/city-explorer";
import { ConsultaMap, type ConsultaPlace } from "@/components/ConsultaMap";
import { ConsultaAnswer } from "@/components/ConsultaAnswer";
import { GooglePlacePicker } from "@/components/GooglePlacePicker";
import { getPlaceDetails, searchPlaces, type PlaceSuggestion } from "@/lib/places.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BackButton } from "@/components/BackButton";
import { toast } from "sonner";
import { hasAiAccess } from "@/lib/ai-access";

export const Route = createFileRoute("/_authenticated/consulta/$ciudad")({
  head: () => ({
    meta: [
      { title: "Consulta de ciudad · City Explorer AI" },
      { name: "description", content: "Consulta con IA información práctica sobre una ciudad: qué ver, gastronomía, transporte, presupuesto y más." },
      { property: "og:title", content: "Consulta de ciudad · City Explorer AI" },
      { property: "og:description", content: "Información de viaje generada con IA para cualquier ciudad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: async () => {
    if (!(await hasAiAccess())) throw redirect({ to: "/dashboard" });
  },
  component: () => (
    <AIManagerProvider>
      <ConsultaPage />
    </AIManagerProvider>
  ),
});

const ALL_ZONES = "__all__";
const CITY_QUERY_ORDER = [
  "que-ver",
  "restaurantes",
  "alojamiento",
  "historia",
  "transporte-urbano",
];

type RegistrationKind = "place" | "restaurant" | "hotel";
type RegistrationCandidate = {
  place: ConsultaPlace;
  kind: RegistrationKind;
  matches: { name: string; kind: RegistrationKind }[];
  register: boolean;
  googlePlace?: PlaceSuggestion | null;
};

function normalizePlaceName(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const PLACE_NAME_STOPWORDS = new Set([
  "a", "al", "de", "del", "el", "en", "la", "las", "los", "por", "para", "y",
  "bar", "cafe", "hotel", "motel", "museo", "parque", "plaza", "restaurante",
  "restaurant", "iglesia", "palacio", "torre",
]);

function placeNameWords(value: unknown) {
  return new Set(
    normalizePlaceName(value)
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3 && !PLACE_NAME_STOPWORDS.has(word)),
  );
}

function arePossibleSamePlaceName(first: unknown, second: unknown) {
  const left = normalizePlaceName(first);
  const right = normalizePlaceName(second);
  if (!left || !right) return false;
  if (left.includes(right) || right.includes(left)) return true;
  const rightWords = placeNameWords(right);
  return Array.from(placeNameWords(left)).some((word) => rightWords.has(word));
}

function registrationKindFromGoogle(place: PlaceSuggestion | null | undefined, fallback: RegistrationKind): RegistrationKind {
  if (!place) return fallback;
  const typeText = normalizePlaceName(`${place.primaryType ?? ""} ${(place.types ?? []).join(" ")}`);
  if (/(hotel|lodging|resort|hostel|guest house|motel)/.test(typeText)) return "hotel";
  if (/(restaurant|cafe|bar|food|meal|bakery|coffee)/.test(typeText)) return "restaurant";
  return fallback;
}

function bestGooglePlace(results: PlaceSuggestion[], place: ConsultaPlace, city: string, country: string) {
  const wanted = normalizePlaceName(place.name);
  const cityKey = normalizePlaceName(city);
  const countryKey = normalizePlaceName(country);
  return results
    .map((candidate) => {
      const name = normalizePlaceName(candidate.name);
      const address = normalizePlaceName(candidate.address ?? "");
      const words = Array.from(placeNameWords(wanted));
      const matchingWords = words.filter((word) => name.includes(word)).length;
      const cityMatches = cityKey && address.includes(cityKey) ? 4 : 0;
      const countryMatches = countryKey && address.includes(countryKey) ? 2 : 0;
      const exactName = name === wanted ? 10 : name.includes(wanted) || wanted.includes(name) ? 6 : 0;
      return { candidate, score: exactName + matchingWords * 2 + cityMatches + countryMatches };
    })
    .filter(({ candidate }) => {
      const address = normalizePlaceName(candidate.address ?? "");
      return !cityKey || address.includes(cityKey) || normalizePlaceName(candidate.name).includes(wanted);
    })
    .sort((a, b) => b.score - a.score)[0]?.candidate ?? null;
}

function ConsultaPage() {
  const { ciudad } = Route.useParams();
  const cityName = decodeURIComponent(ciudad);
  const cityOnlyName = cityName.split(/\s*,\s*/, 1)[0]?.trim() ?? cityName;
  const routeCountry = cityName.split(/\s*,\s*/, 2)[1]?.trim() ?? "";
  const { runModule } = useAIManager();
  const qc = useQueryClient();
  const doPlaceDetails = useServerFn(getPlaceDetails);
  const doSearchPlaces = useServerFn(searchPlaces);
  const { data: cityContext } = useQuery({
    queryKey: ["consulta-city-context", cityName],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase.from("cities").select("id, name, country").eq("user_id", user.id).ilike("name", cityOnlyName).limit(1).maybeSingle();
      return data;
    },
  });
  const countryName = cityContext?.country?.trim() ?? routeCountry;
  const geographicContext = routeCountry ? cityName : [cityName, countryName].filter(Boolean).join(", ");
  const orderedCityQueries = [
    ...CITY_QUERY_ORDER.map((id) => CITY_QUERIES.find((query) => query.id === id)).filter(Boolean),
    ...CITY_QUERIES.filter((query) => !CITY_QUERY_ORDER.includes(query.id)),
  ] as CityQuery[];

  const [active, setActive] = useState<CityQuery | null>(null);
  const [extra, setExtra] = useState("");
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [places, setPlaces] = useState<ConsultaPlace[]>([]);
  const [placeSubject, setPlaceSubject] = useState<string | null>(null);
  const [placeDialogOpen, setPlaceDialogOpen] = useState(false);
  const [placeInput, setPlaceInput] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<PlaceSuggestion | null>(null);
  const [placeDetails, setPlaceDetails] = useState<PlaceSuggestion | null>(null);
  const [placeAccessUrl, setPlaceAccessUrl] = useState<string | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationCandidates, setRegistrationCandidates] = useState<RegistrationCandidate[]>([]);

  // Barrios / zonas
  const [zones, setZones] = useState<string[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zone, setZone] = useState<string>(ALL_ZONES);
  const [manualZone, setManualZone] = useState("");

  // Tipo de comida (consulta Restaurantes)
  const [cuisineOpen, setCuisineOpen] = useState(false);
  const [cuisine, setCuisine] = useState<string>(CUISINE_OPTIONS[0]);
  const [cuisineOther, setCuisineOther] = useState("");

  const [routeOpen, setRouteOpen] = useState(false);
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");

  useEffect(() => {
    let cancelled = false;
    setZonesLoading(true);
    setZones([]);
    setZone(ALL_ZONES);
    setManualZone("");
    const cacheKey = `city-explorer-zones:${cityName.toLocaleLowerCase()}`;
    if (typeof window !== "undefined") {
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) ?? "null");
        if (Array.isArray(cached)) {
          setZones(cached);
          setZonesLoading(false);
          return () => { cancelled = true; };
        }
      } catch {
        // La consulta se volverá a ejecutar si la caché no es válida.
      }
    }
    runModule({
      module: ZONES_MODULE,
      input: `Ciudad y país: ${geographicContext}\n\nDevuelve únicamente un bloque \`\`\`json con la forma {"zonas":["barrio 1","barrio 2"]} listando entre 6 y 15 barrios o zonas geográficas reales de esta ciudad, ordenados por relevancia turística. Sin texto adicional.`,
      fallbackPrompt: `Eres un experto en geografía urbana. Identifica exclusivamente barrios y zonas reales de la ciudad y país indicados en los datos de entrada. Si existe una ciudad homónima en otro país, ignórala. Devuelve únicamente un bloque JSON con la forma {"zonas":["barrio 1","barrio 2"]}, con entre 6 y 15 zonas ordenadas por relevancia turística.\n\n{{input}}`,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.status !== "error") {
          const nextZones = zonesFromResponse(res.response);
          setZones(nextZones);
          if (nextZones.length > 0 && typeof window !== "undefined") sessionStorage.setItem(cacheKey, JSON.stringify(nextZones));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setZonesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cityName, geographicContext, runModule]);

  const zoneLabel = zone === ALL_ZONES ? (manualZone.trim() || null) : zone;

  const run = async (q: CityQuery, cuisineChoice?: string, route?: { origin: string; destination: string }) => {
    setActive(q);
    setPlaceSubject(null);
    setPlaceDetails(null);
    setRunning(true);
    setOutput(null);
    setError(null);
    setPlaces([]);
    try {
      const lines = [
        `Ciudad y país: ${geographicContext}`,
        zoneLabel ? `Zona o barrio: ${zoneLabel}. Restringe TODA la información y los lugares recomendados a esa zona de la ciudad.` : null,
        `Consulta: ${q.title}`,
        q.description,
        cuisineChoice ? `Tipo de comida: ${cuisineChoice}` : null,
        route ? `Origen: ${route.origin}` : null,
        route ? `Destino: ${route.destination}` : null,
        route ? "Indica las mejores opciones de transporte público entre ese origen y ese destino: líneas, paradas, transbordos, duración estimada, frecuencia y coste del billete." : null,
        extra.trim() ? `Detalles adicionales: ${extra.trim()}` : null,
        q.id === "que-ver" && extra.trim()
          ? "Si los detalles adicionales contienen una relacion o lista de lugares, comprueba cada nombre para esta ciudad y conserva TODOS los lugares que puedas verificar. No omitas elementos de la lista por limitar la respuesta. Incluye cada lugar verificado en la respuesta visible y en el bloque JSON interno de places con todos los datos disponibles. Si un nombre no pertenece realmente a esta ciudad o no puedes verificarlo, indicalo expresamente y no inventes su ubicacion."
          : null,
        q.id === "que-ver" ? PRECISE_LOCATION_INSTRUCTION : null,
        "",
        "Responde en español, de forma estructurada y práctica para un viajero.",
        MAP_JSON_INSTRUCTION,
      ].filter(Boolean);

      const res = await runModule({
        module: q.module,
        input: lines.join("\n"),
        fallbackPrompt: fallbackPromptFor(q),
      });
      if (res.status === "error") {
        setError(res.response);
        return;
      }
      const hidden = extractHiddenJson(res.response);
      setOutput(hidden.visible);
      setPlaces(placesFromJson(hidden.data));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al ejecutar la consulta");
    } finally {
      setRunning(false);
    }
  };

  const runPlaceQuery = async () => {
    const subject = placeInput.trim();
    if (!subject) return;

    setPlaceDialogOpen(false);
    setActive(null);
    setPlaceSubject(subject);
    setRunning(true);
    setOutput(null);
    setError(null);
    setPlaces([]);
    setPlaceDetails(null);
    setPlaceAccessUrl(null);

    try {
      let place = selectedPlace;
      if (place?.id) {
        try {
          place = (await doPlaceDetails({ data: { placeId: place.id } })).place;
        } catch {
          // Continue with the validated suggestion if details are unavailable.
        }
      }

      const placeContext = place
        ? [
            `Lugar validado en Google Maps: ${place.name}`,
            place.address ? `Dirección: ${place.address}` : null,
            place.lat != null && place.lng != null ? `Coordenadas: ${place.lat}, ${place.lng}` : null,
            place.googleMapsUri ? `Enlace Google Maps: ${place.googleMapsUri}` : null,
            place.phone ? `Teléfono: ${place.phone}` : null,
            place.website ? `Web oficial: ${place.website}` : null,
            place.rating != null ? `Valoración: ${place.rating}/5` : null,
          ].filter(Boolean).join("\n")
        : `Lugar escrito manualmente por el usuario: ${subject}. Si no puedes identificarlo con certeza, indícalo claramente y no inventes datos.`;

      const input = [
        `Ciudad y país: ${geographicContext}`,
        zoneLabel ? `Zona o barrio: ${zoneLabel}` : null,
        placeContext,
        extra.trim() ? `Detalles adicionales: ${extra.trim()}` : null,
        "",
        "Háblame de este lugar en español, con información detallada y práctica: qué es, historia y contexto, qué se puede ver o hacer, duración recomendada, horarios y precios si son conocidos, cómo llegar, consejos, accesibilidad y advertencias relevantes.",
        MAP_JSON_INSTRUCTION,
      ].filter(Boolean).join("\n");

      const res = await runModule({
        module: "city-explorer.hablame-de",
        input,
        fallbackPrompt: "Háblame de un lugar\n\n{{input}}",
      });
      if (res.status === "error") {
        setError(res.response);
        return;
      }

      const hidden = extractHiddenJson(res.response);
      setOutput(hidden.visible);
      setPlaceDetails(place);
      setPlaceAccessUrl(place?.googleMapsUri ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${subject}, ${cityName}`)}`);
      const selectedPoint = place && place.lat != null && place.lng != null
        ? [{ name: place.name, address: place.address ?? undefined, lat: place.lat, lng: place.lng }]
        : [];
      setPlaces(selectedPoint.length > 0 ? selectedPoint : placesFromJson(hidden.data));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al consultar el lugar");
    } finally {
      setRunning(false);
    }
  };

  const getRegistrationKind = (): RegistrationKind => {
    if (placeSubject) return "place";
    if (active?.id === "restaurantes") return "restaurant";
    if (active?.id === "alojamiento") return "hotel";
    return "place";
  };

  const openRegistration = async () => {
    if (!cityContext?.id || places.length === 0) {
      toast.error("No se ha podido identificar la ciudad o no hay lugares que registrar");
      return;
    }
    setRegistrationLoading(true);
    try {
      const kind = getRegistrationKind();
      const [placesResult, restaurantsResult, hotelsResult] = await Promise.all([
        supabase.from("places").select("name").eq("city_id", cityContext.id),
        supabase.from("restaurants").select("name").eq("city_id", cityContext.id),
        supabase.from("hotels").select("name").eq("city_id", cityContext.id),
      ]);
      const existing = [
        ...(placesResult.data ?? []).map((item: any) => ({ name: item.name, kind: "place" as const })),
        ...(restaurantsResult.data ?? []).map((item: any) => ({ name: item.name, kind: "restaurant" as const })),
        ...(hotelsResult.data ?? []).map((item: any) => ({ name: item.name, kind: "hotel" as const })),
      ];
      const resolved = await Promise.all(places.map(async (place) => {
        let googlePlace: PlaceSuggestion | null = null;
        try {
          const searchQuery = [place.name, cityName, countryName].filter(Boolean).join(", ");
          const searchResult = await doSearchPlaces({
            data: { query: searchQuery },
          });
          const match = bestGooglePlace(searchResult.results, place, cityOnlyName, countryName);
          if (match?.id) {
            googlePlace = (await doPlaceDetails({ data: { placeId: match.id } })).place;
          }
        } catch {
          // Si Google no devuelve un resultado inequ�voco, se conserva el dato de la IA.
        }
        const canonical = googlePlace
          ? {
              ...place,
              name: googlePlace.name || place.name,
              address: googlePlace.address ?? place.address,
              google_maps_url: googlePlace.googleMapsUri ?? place.google_maps_url,
              google_rating: googlePlace.rating ?? place.google_rating,
              phone: googlePlace.phone ?? place.phone,
              lat: googlePlace.lat ?? place.lat,
              lng: googlePlace.lng ?? place.lng,
            }
          : place;
        return {
          place: canonical,
          googlePlace,
          kind: registrationKindFromGoogle(googlePlace, kind),
        };
      }));
      const candidates = resolved.map(({ place, googlePlace, kind: resolvedKind }) => {
        const matches = existing.filter((item) => {
          return arePossibleSamePlaceName(place.name, item.name);
        });
        return { place, kind: resolvedKind, matches, register: matches.length === 0, googlePlace };
      });
      setRegistrationCandidates(candidates);
      setRegistrationOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron comprobar los lugares");
    } finally {
      setRegistrationLoading(false);
    }
  };

  const registerSelectedPlaces = async () => {
    if (!cityContext?.id) return;
    setRegistrationLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Debes iniciar sesión para registrar lugares");
      const selected = registrationCandidates.filter((candidate) => candidate.register);
      for (const candidate of selected) {
        const row = {
          user_id: user.id,
          city_id: cityContext.id,
          visibility: "public" as const,
          name: candidate.place.name,
          address: candidate.place.address ?? null,
          google_maps_url: candidate.place.google_maps_url ?? null,
          google_place_id: candidate.googlePlace?.id ?? null,
          google_rating: candidate.place.google_rating ?? null,
          phone: candidate.place.phone ?? null,
          lat: candidate.place.lat,
          lng: candidate.place.lng,
        };
        const table = candidate.kind === "restaurant" ? "restaurants" : candidate.kind === "hotel" ? "hotels" : "places";
        const payload = candidate.kind === "place"
          ? { ...row, description: candidate.place.description ?? null, category: DEFAULT_PLACE_CATEGORY }
          : candidate.kind === "restaurant"
            ? { ...row, description: candidate.place.description ?? null }
            : { ...row, notes: candidate.place.description ?? null };
        const { error } = await supabase.from(table).insert(payload as any);
        if (error) throw error;
      }
      toast.success(selected.length ? `${selected.length} lugar(es) registrado(s)` : "No se han registrado lugares");
      setRegistrationOpen(false);
      qc.invalidateQueries({ queryKey: ["places", cityContext.id] });
      qc.invalidateQueries({ queryKey: ["restaurants", cityContext.id] });
      qc.invalidateQueries({ queryKey: ["hotels", cityContext.id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudieron registrar los lugares");
    } finally {
      setRegistrationLoading(false);
    }
  };

  const handleQueryClick = (q: CityQuery) => {
    if (q.needsCuisine) {
      setActive(q);
      setCuisineOpen(true);
      return;
    }
    if (q.needsRoute) {
      setActive(q);
      setRouteOpen(true);
      return;
    }
    void run(q);
  };

  const confirmCuisine = () => {
    const choice = cuisine === "Otros" ? cuisineOther.trim() || "Otros" : cuisine;
    setCuisineOpen(false);
    const q = CITY_QUERIES.find((c) => c.needsCuisine) ?? active;
    if (q) void run(q, choice);
  };

  const confirmRoute = () => {
    const o = origin.trim();
    const d = destination.trim();
    if (!o || !d) return;
    setRouteOpen(false);
    const q = CITY_QUERIES.find((c) => c.needsRoute) ?? active;
    if (q) void run(q, undefined, { origin: o, destination: d });
  };

  return (
    <div className="space-y-6">
      <BackButton />

      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl text-primary-foreground" style={{ background: "var(--gradient-primary)" }}>
          <Search className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">City Explorer AI</p>
          <h1 className="font-display text-3xl font-bold leading-tight break-words">{cityName}</h1>
          <p className="text-sm text-muted-foreground">Elige una consulta y la IA responderá con información específica de esta ciudad.</p>
        </div>
        <div className="ml-auto w-full sm:w-64">
          <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MapPin className="size-3.5" /> Barrio o zona
          </label>
          <Select value={zone} onValueChange={(next) => { setZone(next); setManualZone(""); }} disabled={zonesLoading && zones.length === 0}>
            <SelectTrigger>
              <SelectValue placeholder={zonesLoading ? "Cargando zonas…" : "Toda la ciudad"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_ZONES}>Toda la ciudad</SelectItem>
              {zones.map((z) => (
                <SelectItem key={z} value={z}>{z}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={manualZone}
            onChange={(e) => { setManualZone(e.target.value); setZone(ALL_ZONES); }}
            placeholder="O escribe una zona manualmente"
            className="mt-2"
            aria-label="Zona manual"
          />
          {zones.length === 0 && !zonesLoading && <p className="mt-1 text-xs text-muted-foreground">No se encontraron zonas. La zona escrita se usará directamente, sin validación.</p>}
        </div>
      </header>

      <div className="rounded-2xl border bg-card p-4 shadow-soft">
        <label className="text-sm font-medium" htmlFor="extra">Detalles adicionales (opcional)</label>
        <Textarea
          id="extra"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          rows={2}
          className="mt-2 resize-none"
          placeholder="Ej. viajo con niños 3 días en noviembre, presupuesto medio…"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => { setPlaceInput(""); setSelectedPlace(null); setPlaceDialogOpen(true); }}
          disabled={running}
          className="rounded-2xl border bg-card p-4 text-left shadow-soft transition hover:border-primary/50 disabled:opacity-60"
        >
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-primary" />
            <span className="font-semibold">Háblame de ...</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Selecciona un lugar de Google Maps o escríbelo manualmente.</p>
        </button>
        {orderedCityQueries.map((q) => (
          <button
            key={q.id}
            onClick={() => handleQueryClick(q)}
            disabled={running}
            className={`rounded-2xl border bg-card p-4 text-left shadow-soft transition hover:border-primary/50 disabled:opacity-60 ${
              active?.id === q.id ? "border-primary" : ""
            }`}
          >
            <div className="flex items-center gap-2">
              {q.needsCuisine ? <UtensilsCrossed className="size-4 text-primary" /> : q.needsRoute ? <RouteIcon className="size-4 text-primary" /> : <Sparkles className="size-4 text-primary" />}
              <span className="font-semibold">{q.title}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{q.description}</p>
          </button>
        ))}
      </div>

      <section className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">
            {placeSubject ? `Háblame de ${placeSubject}` : active ? `${active.title} · ${cityName}${zoneLabel ? ` · ${zoneLabel}` : ""}` : "Respuesta"}
          </h2>
          {active && !running && (
            <Button size="sm" variant="outline" onClick={() => handleQueryClick(active)}>Volver a consultar</Button>
          )}
        </div>
        {running ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a la IA…</p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : output ? (
          <div className="space-y-4">
            {placeDetails && (
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{placeDetails.name}</h3>
                    {placeDetails.address && <p className="mt-1 text-sm text-muted-foreground">{placeDetails.address}</p>}
                    {placeDetails.primaryType && <p className="mt-1 text-xs text-muted-foreground">{placeDetails.primaryType}</p>}
                  </div>
                  {placeDetails.rating != null && <span className="text-sm text-amber-accent">★ {placeDetails.rating.toFixed(1)}</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  {placeDetails.googleMapsUri && <a href={placeDetails.googleMapsUri} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><MapPin className="size-3.5" /> Google Maps <ExternalLink className="size-3" /></a>}
                  {placeDetails.website && <a href={placeDetails.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><Globe className="size-3.5" /> Web oficial <ExternalLink className="size-3" /></a>}
                  {placeDetails.phone && <a href={`tel:${placeDetails.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline"><Phone className="size-3.5" /> {placeDetails.phone}</a>}
                </div>
              </div>
            )}
            {placeSubject && placeAccessUrl && !placeDetails && (
              <a href={placeAccessUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                <MapPin className="size-3.5" /> Abrir este lugar en Google Maps <ExternalLink className="size-3" />
              </a>
            )}
            {places.length > 0 && <ConsultaMap places={places} />}
            {(placeSubject || ["que-ver", "restaurantes", "alojamiento"].includes(active?.id ?? "")) && places.length > 0 && (
              <Button variant="outline" onClick={() => void openRegistration()} disabled={registrationLoading}>
                <BookmarkPlus className="size-4" /> Registrar lugares recuperados
              </Button>
            )}
            <ConsultaAnswer text={output} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Selecciona una consulta para ver la respuesta.</p>
        )}
      </section>

      <Dialog open={placeDialogOpen} onOpenChange={setPlaceDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Háblame de ...</DialogTitle>
            <DialogDescription>Busca y selecciona un lugar validado en Google Maps. Si no aparece, escríbelo manualmente.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <GooglePlacePicker
              label="Seleccionar en Google Maps"
              context={geographicContext}
              onSelect={(place) => { setSelectedPlace(place); setPlaceInput(place.name); }}
            />
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="place-subject">Lugar a consultar</label>
              <Input
                id="place-subject"
                value={placeInput}
                onChange={(e) => { setPlaceInput(e.target.value); setSelectedPlace(null); }}
                placeholder={`Ej. Museo del Prado, ${cityName}`}
                maxLength={200}
              />
              <p className="text-xs text-muted-foreground">La sugerencia seleccionada queda validada por Google Maps; también puedes escribir cualquier lugar.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlaceDialogOpen(false)}>Cancelar</Button>
            <Button onClick={() => void runPlaceQuery()} disabled={!placeInput.trim() || running}>Consultar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={registrationOpen} onOpenChange={setRegistrationOpen}>
        <DialogContent className="max-h-[85vh] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Registrar lugares recuperados</DialogTitle>
            <DialogDescription>
              Se han comprobado los nombres sin distinguir acentos. Marca los elementos que quieras registrar como nuevos.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
            {registrationCandidates.map((candidate, index) => (
              <label key={`${candidate.place.name}-${index}`} className="flex cursor-pointer gap-3 rounded-xl border border-border p-3 hover:bg-secondary/40">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary"
                  checked={candidate.register}
                  onChange={(event) => setRegistrationCandidates((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, register: event.target.checked } : item))}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{candidate.place.name}</span>
                  {candidate.place.address && <span className="block text-sm text-muted-foreground">{candidate.place.address}</span>}
                  {candidate.matches.length > 0 ? (
                    <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                      Coincide con: {candidate.matches.map((match) => `${match.name} (${match.kind})`).join(", ")}. Por defecto no se registra.
                    </span>
                  ) : (
                    <span className="mt-1 block text-xs text-muted-foreground">No se encontraron coincidencias.</span>
                  )}
                </span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRegistrationOpen(false)} disabled={registrationLoading}>Cancelar</Button>
            <Button onClick={() => void registerSelectedPlaces()} disabled={registrationLoading}>
              {registrationLoading && <Loader2 className="size-4 animate-spin" />}
              Confirmar selección
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={routeOpen} onOpenChange={setRouteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transporte urbano</DialogTitle>
            <DialogDescription>Indica el origen y el destino dentro de {cityName}.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-4 overflow-y-auto">
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="origen">Origen</label>
              <Input id="origen" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Escribe el punto de partida" maxLength={200} />
              <GooglePlacePicker label="Buscar origen en Google Maps" context={geographicContext} onSelect={(p) => setOrigin([p.name, p.address].filter(Boolean).join(", "))} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="destino">Destino</label>
              <Input id="destino" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Escribe el destino" maxLength={200} />
              <GooglePlacePicker label="Buscar destino en Google Maps" context={geographicContext} onSelect={(p) => setDestination([p.name, p.address].filter(Boolean).join(", "))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRouteOpen(false)}>Cancelar</Button>
            <Button onClick={confirmRoute} disabled={!origin.trim() || !destination.trim()}>Consultar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cuisineOpen} onOpenChange={setCuisineOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tipo de comida</DialogTitle>
            <DialogDescription>Elige qué cocina quieres que la IA considere en {cityName}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={cuisine} onValueChange={setCuisine}>
              <SelectTrigger>
                <SelectValue placeholder="Selecciona un tipo" />
              </SelectTrigger>
              <SelectContent>
                {CUISINE_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {cuisine === "Otros" && (
              <Input
                value={cuisineOther}
                onChange={(e) => setCuisineOther(e.target.value)}
                placeholder="Escribe el tipo de comida (ej. tailandesa)"
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCuisineOpen(false)}>Cancelar</Button>
            <Button onClick={confirmCuisine}>Consultar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
