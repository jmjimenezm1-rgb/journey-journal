import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Sparkles, Search, MapPin, UtensilsCrossed, Route as RouteIcon } from "lucide-react";
import { AIManagerProvider, useAIManager } from "@/lib/ai-manager/store";
import {
  CITY_QUERIES,
  fallbackPromptFor,
  extractHiddenJson,
  placesFromJson,
  zonesFromResponse,
  MAP_JSON_INSTRUCTION,
  ZONES_MODULE,
  CUISINE_OPTIONS,
  type CityQuery,
} from "@/lib/city-explorer";
import { ConsultaMap, type ConsultaPlace } from "@/components/ConsultaMap";
import { ConsultaAnswer } from "@/components/ConsultaAnswer";
import { GooglePlacePicker } from "@/components/GooglePlacePicker";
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
  component: () => (
    <AIManagerProvider>
      <ConsultaPage />
    </AIManagerProvider>
  ),
});

const ALL_ZONES = "__all__";

function ConsultaPage() {
  const { ciudad } = Route.useParams();
  const cityName = decodeURIComponent(ciudad);
  const { runModule } = useAIManager();

  const [active, setActive] = useState<CityQuery | null>(null);
  const [extra, setExtra] = useState("");
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [places, setPlaces] = useState<ConsultaPlace[]>([]);

  // Barrios / zonas
  const [zones, setZones] = useState<string[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zone, setZone] = useState<string>(ALL_ZONES);

  // Tipo de comida (consulta Restaurantes)
  const [cuisineOpen, setCuisineOpen] = useState(false);
  const [cuisine, setCuisine] = useState<string>(CUISINE_OPTIONS[0]);
  const [cuisineOther, setCuisineOther] = useState("");

  // Origen y destino (consulta Transporte urbano)
  const [routeOpen, setRouteOpen] = useState(false);
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");

  useEffect(() => {
    let cancelled = false;
    setZonesLoading(true);
    setZones([]);
    setZone(ALL_ZONES);
    runModule({
      module: ZONES_MODULE,
      input: `Ciudad: ${cityName}\n\nDevuelve únicamente un bloque \`\`\`json con la forma {"zonas":["barrio 1","barrio 2"]} listando entre 8 y 25 barrios o zonas geográficas reales de esta ciudad, ordenados por relevancia turística. Sin texto adicional.`,
      fallbackPrompt: `Barrios y zonas de ciudad\n\n{{input}}`,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.status !== "error") setZones(zonesFromResponse(res.response));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setZonesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cityName, runModule]);

  const zoneLabel = zone === ALL_ZONES ? null : zone;

  const run = async (q: CityQuery, cuisineChoice?: string, route?: { origin: string; destination: string }) => {
    setActive(q);
    setRunning(true);
    setOutput(null);
    setError(null);
    setPlaces([]);
    try {
      const lines = [
        `Ciudad: ${cityName}`,
        zoneLabel ? `Zona o barrio: ${zoneLabel}. Restringe TODA la información y los lugares recomendados a esa zona de la ciudad.` : null,
        `Consulta: ${q.title}`,
        q.description,
        cuisineChoice ? `Tipo de comida: ${cuisineChoice}` : null,
        route ? `Origen: ${route.origin}` : null,
        route ? `Destino: ${route.destination}` : null,
        route ? "Indica las mejores opciones de transporte público entre ese origen y ese destino: líneas, paradas, transbordos, duración estimada, frecuencia y coste del billete." : null,
        extra.trim() ? `Detalles adicionales: ${extra.trim()}` : null,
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
          <Select value={zone} onValueChange={setZone} disabled={zonesLoading && zones.length === 0}>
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
        {CITY_QUERIES.map((q) => (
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
            {active ? `${active.title} · ${cityName}${zoneLabel ? ` · ${zoneLabel}` : ""}` : "Respuesta"}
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
            {places.length > 0 && <ConsultaMap places={places} />}
            <ConsultaAnswer text={output} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Selecciona una consulta para ver la respuesta.</p>
        )}
      </section>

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
              <GooglePlacePicker label="Buscar origen en Google Maps" onSelect={(p) => setOrigin([p.name, p.address].filter(Boolean).join(", "))} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="destino">Destino</label>
              <Input id="destino" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Escribe el destino" maxLength={200} />
              <GooglePlacePicker label="Buscar destino en Google Maps" onSelect={(p) => setDestination([p.name, p.address].filter(Boolean).join(", "))} />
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
