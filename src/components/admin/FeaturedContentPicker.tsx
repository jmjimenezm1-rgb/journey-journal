import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";

export type FeaturedContentType =
  | "trip"
  | "city"
  | "place"
  | "photo"
  | "instagram"
  | "passport"
  | "profile";

export type FeaturedOption = {
  type: FeaturedContentType;
  id: string;
  title: string;
  detail?: string;
  searchText: string;
};

export type FeaturedSelection = {
  slot: number;
  content_type: string;
  content_id: string;
};

const CATEGORIES: Array<{ value: FeaturedContentType | "all"; label: string }> = [
  { value: "all", label: "Todas las categorías" },
  { value: "trip", label: "Viaje" },
  { value: "city", label: "Ciudad" },
  { value: "place", label: "Lugar" },
  { value: "photo", label: "Fotografía" },
  { value: "instagram", label: "Instagram" },
  { value: "passport", label: "Pasaporte digital" },
  { value: "profile", label: "Favoritos" },
];

export const FEATURED_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CATEGORIES.filter((category) => category.value !== "all").map((category) => [
    category.value,
    category.label,
  ]),
);

const MAX_RESULTS = 50;

/** Minúsculas y sin acentos, para que «cordoba» encuentre «Córdoba». */
function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function FeaturedContentPicker({
  slot,
  options,
  current,
  assignedSlots,
  loading,
  onSave,
}: {
  slot: number;
  options: FeaturedOption[];
  current?: FeaturedSelection;
  /** Clave «tipo:id» -> destacado que ya lo tiene asignado. */
  assignedSlots: Record<string, number>;
  loading: boolean;
  onSave: (slot: number, value: string) => Promise<boolean>;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<FeaturedContentType | "all">("all");
  const [saving, setSaving] = useState(false);

  const currentValue = current ? `${current.content_type}:${current.content_id}` : "";
  const currentOption = current
    ? options.find((option) => `${option.type}:${option.id}` === currentValue)
    : undefined;

  const counts = useMemo(() => {
    const byType: Record<string, number> = {};
    for (const option of options) byType[option.type] = (byType[option.type] ?? 0) + 1;
    return byType;
  }, [options]);

  const term = normalize(search);
  const filtering = category !== "all" || term.length > 0;

  const results = useMemo(() => {
    if (!filtering) return [];
    const tokens = term.split(/\s+/).filter(Boolean);
    const scored: Array<{ option: FeaturedOption; score: number; index: number }> = [];
    options.forEach((option, index) => {
      if (category !== "all" && option.type !== category) return;
      const haystack = normalize(option.searchText);
      if (!tokens.every((token) => haystack.includes(token))) return;
      const title = normalize(option.title);
      const score = !term
        ? 3
        : title === term
          ? 0
          : title.startsWith(term)
            ? 1
            : title.includes(term)
              ? 2
              : 3;
      scored.push({ option, score, index });
    });
    return scored
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((entry) => entry.option);
  }, [options, category, term, filtering]);

  const shownResults = results.slice(0, MAX_RESULTS);

  const assign = async (value: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const saved = await onSave(slot, value);
      if (saved) {
        setSearch("");
        setCategory("all");
      }
    } finally {
      setSaving(false);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setCategory("all");
  };

  return (
    <div className="rounded-xl border border-border bg-background/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">Destacado {slot}</h3>
        {current && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void assign("")}
            className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          >
            Quitar
          </button>
        )}
      </div>

      <div className="mt-2 min-h-10 text-sm">
        {currentOption ? (
          <>
            <span className="mr-2 inline-block rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
              {FEATURED_CATEGORY_LABELS[currentOption.type] ?? currentOption.type}
            </span>
            <span className="font-medium">{currentOption.title}</span>
            {currentOption.detail && (
              <span className="block text-xs text-muted-foreground">{currentOption.detail}</span>
            )}
          </>
        ) : current ? (
          <span className="text-muted-foreground">
            {FEATURED_CATEGORY_LABELS[current.content_type] ?? current.content_type} ya no
            disponible entre el contenido público. Busca otro para sustituirlo o quítalo.
          </span>
        ) : (
          <span className="text-muted-foreground">Sin asignar</span>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
        <div>
          <label htmlFor={`featured-search-${slot}`} className="text-xs font-medium">
            Buscar
          </label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id={`featured-search-${slot}`}
              type="search"
              value={search}
              disabled={loading || saving}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nombre, ciudad o país"
              className="block w-full rounded-md border border-input bg-background py-2 pl-9 pr-9 text-sm disabled:opacity-50"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <div>
          <label htmlFor={`featured-category-${slot}`} className="text-xs font-medium">
            Categoría
          </label>
          <select
            id={`featured-category-${slot}`}
            value={category}
            disabled={loading || saving}
            onChange={(event) => setCategory(event.target.value as FeaturedContentType | "all")}
            className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
          >
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
                {item.value === "all" ? ` (${options.length})` : ` (${counts[item.value] ?? 0})`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-muted-foreground">Cargando opciones…</p>
      ) : !filtering ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Escribe para buscar en todo el contenido público o elige una categoría para ver solo ese
          tipo.
        </p>
      ) : (
        <div className="mt-3">
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {results.length === 1 ? "1 resultado" : `${results.length} resultados`}
            {results.length > shownResults.length &&
              ` · se muestran los ${shownResults.length} primeros; afina la búsqueda para ver el resto`}
          </p>
          {shownResults.length > 0 ? (
            <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {shownResults.map((option) => {
                const value = `${option.type}:${option.id}`;
                const isCurrent = value === currentValue;
                const otherSlot = assignedSlots[value];
                const takenElsewhere = otherSlot !== undefined && otherSlot !== slot;
                return (
                  <li key={value}>
                    <button
                      type="button"
                      disabled={saving || isCurrent || takenElsewhere}
                      onClick={() => void assign(value)}
                      title={
                        takenElsewhere
                          ? `Ya está en el destacado ${otherSlot}; quítalo de allí para moverlo`
                          : undefined
                      }
                      className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-secondary/60 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <span className="mt-0.5 shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                        {FEATURED_CATEGORY_LABELS[option.type] ?? option.type}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{option.title}</span>
                        {option.detail && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {option.detail}
                          </span>
                        )}
                      </span>
                      {isCurrent ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                          <Check className="h-4 w-4" /> Actual
                        </span>
                      ) : takenElsewhere ? (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          Destacado {otherSlot}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-2 rounded-xl border border-border px-3 py-3 text-sm text-muted-foreground">
              Sin resultados
              {search.trim() && (
                <>
                  {" "}
                  para «<span className="font-medium text-foreground">{search.trim()}</span>»
                </>
              )}
              {category !== "all" && <> en {FEATURED_CATEGORY_LABELS[category]}</>}.{" "}
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-foreground underline underline-offset-2"
              >
                Limpiar búsqueda y filtro
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
