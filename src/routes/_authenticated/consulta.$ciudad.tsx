import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, Sparkles, Search } from "lucide-react";
import { AIManagerProvider, useAIManager } from "@/lib/ai-manager/store";
import {
  CITY_QUERIES,
  fallbackPromptFor,
  extractHiddenJson,
  placesFromJson,
  MAP_JSON_INSTRUCTION,
  type CityQuery,
} from "@/lib/city-explorer";
import { ConsultaMap, type ConsultaPlace } from "@/components/ConsultaMap";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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

function ConsultaPage() {
  const { ciudad } = Route.useParams();
  const cityName = decodeURIComponent(ciudad);
  const { runModule } = useAIManager();

  const [active, setActive] = useState<CityQuery | null>(null);
  const [extra, setExtra] = useState("");
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (q: CityQuery) => {
    setActive(q);
    setRunning(true);
    setOutput(null);
    setError(null);
    try {
      const res = await runModule({
        module: q.module,
        input: `Ciudad: ${cityName}\nConsulta: ${q.title}\n${q.description}${extra.trim() ? `\nDetalles adicionales: ${extra.trim()}` : ""}\n\nResponde en español, de forma estructurada y práctica para un viajero.`,
        fallbackPrompt: fallbackPromptFor(q),
      });
      if (res.status === "error") setError(res.response);
      else setOutput(res.response);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al ejecutar la consulta");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <BackButton />

      <header className="flex flex-wrap items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl text-primary-foreground" style={{ background: "var(--gradient-primary)" }}>
          <Search className="size-5" />
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">City Explorer AI</p>
          <h1 className="font-display text-3xl font-bold leading-tight break-words">{cityName}</h1>
          <p className="text-sm text-muted-foreground">Elige una consulta y la IA responderá con información específica de esta ciudad.</p>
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
            onClick={() => run(q)}
            disabled={running}
            className={`rounded-2xl border bg-card p-4 text-left shadow-soft transition hover:border-primary/50 disabled:opacity-60 ${
              active?.id === q.id ? "border-primary" : ""
            }`}
          >
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <span className="font-semibold">{q.title}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{q.description}</p>
          </button>
        ))}
      </div>

      <section className="rounded-2xl border bg-card p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">{active ? `${active.title} · ${cityName}` : "Respuesta"}</h2>
          {active && !running && (
            <Button size="sm" variant="outline" onClick={() => run(active)}>Volver a consultar</Button>
          )}
        </div>
        {running ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Consultando a la IA…</p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : output ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{output}</p>
        ) : (
          <p className="text-sm text-muted-foreground">Selecciona una consulta para ver la respuesta.</p>
        )}
      </section>
    </div>
  );
}
