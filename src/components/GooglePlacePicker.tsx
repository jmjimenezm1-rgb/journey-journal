import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { searchPlaces, type PlaceSuggestion } from "@/lib/places.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Loader2, MapPin, ExternalLink } from "lucide-react";
import { toast } from "sonner";

type Props = {
  onSelect: (place: PlaceSuggestion) => void;
  bias?: { lat: number; lng: number } | null;
  placeholder?: string;
  label?: string;
  context?: string;
};

export function GooglePlacePicker({ onSelect, bias, placeholder = "Buscar en Google Maps…", label, context }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<PlaceSuggestion | null>(null);
  const doSearch = useServerFn(searchPlaces);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const searchQuery = [q, context?.trim()].filter(Boolean).join(", ");
        const { results } = await doSearch({ data: { query: searchQuery, bias: bias ?? null } });
        setResults(results);
      } catch (err: any) {
        toast.error(err?.message ?? "Error buscando en Google");
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query, bias, context, doSearch]);

  const choose = (p: PlaceSuggestion) => {
    setSelected(p);
    setResults([]);
    setQuery(p.name);
    onSelect(p);
  };

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Search className="h-3.5 w-3.5" /> {label ?? "Buscar en Google Maps"}
      </div>
      <div className="relative">
        <Input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setSelected(null); }}
          placeholder={placeholder}
          maxLength={200}
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </div>
      {results.length > 0 && !selected && (
        <div className="max-h-64 overflow-y-auto rounded-md border border-border bg-background">
          {results.map((r) => (
            <button
              type="button"
              key={r.id}
              onClick={() => choose(r)}
              className="flex w-full items-start gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-accent"
            >
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="flex-1">
                <span className="block font-medium">{r.name}</span>
                {r.address && <span className="block text-xs text-muted-foreground">{r.address}</span>}
              </span>
              {typeof r.rating === "number" && (
                <span className="text-xs text-amber-accent">★ {r.rating.toFixed(1)}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div className="rounded-md border border-primary/30 bg-primary/5 p-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-medium text-foreground">{selected.name}</p>
              {selected.address && <p className="text-muted-foreground">{selected.address}</p>}
            </div>
            {selected.googleMapsUri && (
              <a href={selected.googleMapsUri} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline">
                Google Maps <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" className="mt-1 h-6 px-2 text-xs" onClick={() => { setSelected(null); setQuery(""); }}>
            Cambiar selección
          </Button>
        </div>
      )}
    </div>
  );
}
