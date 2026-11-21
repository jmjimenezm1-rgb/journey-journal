import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { MapPin, Sun, Coins, Languages, Clock, Search } from "lucide-react";
import { groupByRelevance } from "@/lib/relevance";
import { HeicImage } from "@/components/HeicImage";
import { useCityCovers } from "@/lib/covers";
import { norm } from "@/lib/profile-stats";
import { Input } from "@/components/ui/input";
import { PublicEngagement } from "@/components/PublicEngagement";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/explore/cities/")({
  head: () => ({ meta: [{ title: "Ciudades públicas · Atlas" }] }),
  ssr: false,
  component: PublicCitiesPage,
});

function PublicCitiesPage() {
  const { data: cities, isLoading } = useQuery({
    queryKey: ["public-cities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cities")
        .select(
          "id,name,country,description,best_season,currency,language,recommended_days,cover_url,relevance,copied_from_city_id",
        )
        .eq("visibility", "public")
        .order("name");

      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: covers } = useCityCovers(cities ?? undefined);

  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"city" | "country">("city");
  const navigate = useNavigate();

  const visible = useMemo(() => {
    let out = (cities ?? []) as any[];

    const q = norm(query);

    if (q) {
      out = out.filter((c) => {
        return (
          norm(c.name).includes(q) || norm(c.country).includes(q) || norm(c.description).includes(q)
        );
      });
    }

    return out.slice().sort((a, b) => {
      if (sortBy === "country") {
        return (
          (a.country ?? "").localeCompare(b.country ?? "", "es", { sensitivity: "base" }) ||
          (a.name ?? "").localeCompare(b.name ?? "", "es", { sensitivity: "base" })
        );
      }

      return (a.name ?? "").localeCompare(b.name ?? "", "es", { sensitivity: "base" });
    });
  }, [cities, query, sortBy]);

  const groups = useMemo(() => {
    if (sortBy === "country") {
      const countryMap = new Map<string, any[]>();

      visible.forEach((city) => {
        const country = String(city.country || "").trim() || "Sin país";

        if (!countryMap.has(country)) {
          countryMap.set(country, []);
        }

        countryMap.get(country)?.push(city);
      });

      return Array.from(countryMap.entries())
        .sort(([a], [b]) =>
          a.localeCompare(b, "es", {
            sensitivity: "base",
          }),
        )
        .map(([country, items]) => ({
          key: country,
          label: country,
          items,
        }));
    }

    return groupByRelevance(visible);
  }, [visible, sortBy]);

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />

        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>

          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
            Ciudades públicas
          </h1>

          <p className="mt-3 max-w-2xl text-cream/75">
            Fichas detalladas de ciudades compartidas por la comunidad.
          </p>
        </div>
      </div>

      <main className="container mx-auto px-6 py-12">
        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por ciudad, país o descripción..."
              className="pl-9"
            />
          </div>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as "city" | "country")}>
            <SelectTrigger className="sm:w-56">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="city">Ordenar por ciudad</SelectItem>

              <SelectItem value="country">Ordenar por país</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : visible.length > 0 ? (
          <div className="space-y-12">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">
                  {group.label}
                </h2>

                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((c: any) => (
                    <div key={c.id} className="relative">
                      <PublicEngagement targetType="city" targetId={c.id} targetName={c.name} />
                      <Link
                        to="/explore/cities/$id"
                        params={{ id: c.id }}
                        search={{ placeId: undefined }}
                        className="relative block overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-warm"
                      >
                        {(covers?.[c.id] || c.cover_url) && (
                          <div className="aspect-[16/10] overflow-hidden bg-secondary">
                            {c.cover_url ? (
                              <img
                                src={c.cover_url}
                                alt={c.name}
                                className="h-full w-full object-cover"
                              />
                            ) : covers?.[c.id] ? (
                              <HeicImage
                                storagePath={covers[c.id]!}
                                alt={c.name}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate({ to: "/explore/city-overview/$id", params: { id: c.id } });
                          }}
                          className="absolute right-3 top-3 z-20 rounded-full bg-cream/90 px-2.5 py-1 text-xs font-medium text-ink shadow hover:bg-cream"
                        >
                          Lo principal
                        </button>

                        <div className="p-6">
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className="font-display text-2xl font-semibold">{c.name}</h3>

                              <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                                <MapPin className="h-3.5 w-3.5" />
                                {c.country}
                              </p>
                            </div>
                          </div>

                          {c.description && (
                            <p className="mt-3 text-sm text-foreground/80 line-clamp-3">
                              {c.description}
                            </p>
                          )}

                          <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                            {c.best_season && (
                              <span className="flex items-center gap-1">
                                <Sun className="h-3 w-3" />
                                {c.best_season}
                              </span>
                            )}

                            {c.currency && (
                              <span className="flex items-center gap-1">
                                <Coins className="h-3 w-3" />
                                {c.currency}
                              </span>
                            )}

                            {c.language && (
                              <span className="flex items-center gap-1">
                                <Languages className="h-3 w-3" />
                                {c.language}
                              </span>
                            )}

                            {c.recommended_days && (
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {c.recommended_days} días
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">
            <MapPin className="mx-auto h-10 w-10 text-muted-foreground" />

            <p className="mt-4 text-muted-foreground">
              No se han encontrado ciudades que coincidan con tu búsqueda.
            </p>

            <Link
              to="/login"
              search={{ mode: "signup" }}
              className="mt-4 inline-block text-sm font-medium text-primary underline"
            >
              Comparte la primera
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
