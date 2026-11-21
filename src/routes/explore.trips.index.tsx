import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { Plane, MapPin, Search } from "lucide-react";
import { groupByRelevance } from "@/lib/relevance";
import { HeicImage } from "@/components/HeicImage";
import { useTripCovers } from "@/lib/covers";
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

export const Route = createFileRoute("/explore/trips/")({
  head: () => ({ meta: [{ title: "Viajes públicos · Atlas" }] }),
  ssr: false,
  component: PublicTripsPage,
});

const STATUS_LABEL: Record<string, string> = {
  planned: "Planificado",
  ongoing: "En curso",
  finished: "Finalizado",
};

const STATUS_COLOR: Record<string, string> = {
  planned: "bg-secondary text-secondary-foreground",
  ongoing: "bg-accent text-accent-foreground",
  finished: "bg-primary text-primary-foreground",
};

const STATUS_ORDER: Record<string, number> = {
  ongoing: 0,
  planned: 1,
  finished: 2,
};

type SortBy = "date" | "dateAsc" | "status" | "countries";

function PublicTripsPage() {
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  const { data: trips, isLoading } = useQuery({
    queryKey: ["public-trips"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select(
          "id,name,countries,start_date,end_date,status,description,cover_url,relevance,created_at,copied_from_trip_id",
        )
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

      if (error) throw error;

      return data ?? [];
    },
  });

  const { data: covers } = useTripCovers(trips ?? undefined);

  const visible = useMemo(() => {
    let out = (trips ?? []) as any[];

    const getCountriesText = (t: any) => {
      if (Array.isArray(t.countries)) {
        return t.countries.join(" ");
      }

      return "";
    };

    const getPrimaryCountry = (t: any) => {
      if (Array.isArray(t.countries) && t.countries.length > 0) {
        const firstCountry = String(t.countries[0]).trim();
        return firstCountry || "Sin país";
      }

      return "Sin país";
    };

    const dateKey = (t: any) => {
      const value = t.start_date ?? t.created_at;
      const time = value ? new Date(value).getTime() : 0;

      return Number.isNaN(time) ? 0 : time;
    };

    const q = norm(query);

    if (q) {
      out = out.filter((t) => {
        const year = t.start_date ? String(new Date(t.start_date).getFullYear()) : "";

        const endYear = t.end_date ? String(new Date(t.end_date).getFullYear()) : "";

        const countries = norm(getCountriesText(t));
        const status = norm(STATUS_LABEL[t.status]);

        return (
          norm(t.name).includes(q) ||
          countries.includes(q) ||
          status.includes(q) ||
          year.includes(q) ||
          endYear.includes(q)
        );
      });
    }

    if (sortBy === "status") {
      return out
        .slice()
        .sort(
          (a, b) =>
            (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
            dateKey(b) - dateKey(a),
        );
    }

    if (sortBy === "dateAsc") {
      return out.slice().sort((a, b) => dateKey(a) - dateKey(b));
    }

    if (sortBy === "countries") {
      return out.slice().sort((a, b) => {
        const countryCompare = getPrimaryCountry(a).localeCompare(getPrimaryCountry(b), "es", {
          sensitivity: "base",
        });

        if (countryCompare !== 0) return countryCompare;

        return dateKey(b) - dateKey(a);
      });
    }

    return out.slice().sort((a, b) => dateKey(b) - dateKey(a));
  }, [trips, query, sortBy]);

  const groups = useMemo(() => {
    const getPrimaryCountry = (t: any) => {
      if (Array.isArray(t.countries) && t.countries.length > 0) {
        const firstCountry = String(t.countries[0]).trim();
        return firstCountry || "Sin país";
      }

      return "Sin país";
    };

    if (sortBy === "status") {
      return (["ongoing", "planned", "finished"] as const)
        .map((s) => ({
          key: s,
          label: STATUS_LABEL[s],
          items: visible.filter((t) => t.status === s),
        }))
        .filter((g) => g.items.length > 0);
    }

    if (sortBy === "dateAsc") {
      return [
        {
          key: "dateAsc",
          label: "Fecha creciente",
          items: visible,
        },
      ];
    }

    if (sortBy === "countries") {
      const countryMap = new Map<string, any[]>();

      visible.forEach((trip) => {
        const country = getPrimaryCountry(trip);

        if (!countryMap.has(country)) {
          countryMap.set(country, []);
        }

        countryMap.get(country)?.push(trip);
      });

      return Array.from(countryMap.entries())
        .sort(([a], [b]) => a.localeCompare(b, "es", { sensitivity: "base" }))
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
            Viajes públicos
          </h1>

          <p className="mt-3 max-w-2xl text-cream/75">
            Diarios de viaje compartidos por nuestra comunidad.
          </p>
        </div>
      </div>

      <main className="container mx-auto px-6 py-12">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por año, país, nombre o estado..."
              className="pl-9"
            />
          </div>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortBy)}>
            <SelectTrigger className="sm:w-64">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="date">Ordenar por fecha reciente</SelectItem>
              <SelectItem value="dateAsc">Ordenar por fecha creciente</SelectItem>
              <SelectItem value="status">Ordenar por estado</SelectItem>
              <SelectItem value="countries">Ordenar por país</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Cargando...</p>
        ) : visible.length > 0 ? (
          <div className="space-y-12">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">
                  {group.label}
                </h2>

                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((t: any) => (
                    <div key={t.id} className="relative">
                      <PublicEngagement targetType="trip" targetId={t.id} targetName={t.name} />
                      <Link
                        to="/explore/trips/$id"
                        params={{ id: t.id }}
                        className="group relative block overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-1 hover:shadow-warm"
                      >
                        <div className="aspect-[16/10] overflow-hidden bg-secondary">
                          {t.cover_url ? (
                            <img
                              src={t.cover_url}
                              alt={t.name}
                              className="h-full w-full object-cover"
                            />
                          ) : covers?.[t.id] ? (
                            <HeicImage
                              storagePath={covers[t.id]!}
                              alt={t.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-secondary to-clay text-primary">
                              <Plane className="h-10 w-10" />
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate({ to: "/explore/trip-overview/$id", params: { id: t.id } });
                          }}
                          className="absolute right-3 top-3 z-20 rounded-full bg-cream/90 px-2.5 py-1 text-xs font-medium text-ink shadow hover:bg-cream"
                        >
                          Lo principal
                        </button>

                        <div className="p-5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLOR[t.status]}`}
                            >
                              {STATUS_LABEL[t.status]}
                            </span>

                            {t.start_date && (
                              <span className="text-xs text-muted-foreground">
                                {new Date(t.start_date).getFullYear()}
                              </span>
                            )}
                          </div>

                          <h3 className="mt-3 font-display text-xl font-semibold">{t.name}</h3>

                          {t.countries?.length > 0 && (
                            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                              <MapPin className="h-3.5 w-3.5" />
                              {t.countries.join(" · ")}
                            </p>
                          )}

                          {t.description && (
                            <p className="mt-3 text-sm text-foreground/75 line-clamp-3">
                              {t.description}
                            </p>
                          )}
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
            <Plane className="mx-auto h-10 w-10 text-muted-foreground" />

            <p className="mt-4 text-muted-foreground">
              {query.trim()
                ? "Ningún viaje coincide con la búsqueda."
                : "Aún no hay viajes públicos."}
            </p>

            {!query.trim() && (
              <Link
                to="/login"
                search={{ mode: "signup" }}
                className="mt-4 inline-block text-sm font-medium text-primary underline"
              >
                Crea el primero
              </Link>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
