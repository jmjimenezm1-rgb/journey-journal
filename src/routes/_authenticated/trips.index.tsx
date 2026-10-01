import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Plane,
  MapPin,
  FileSpreadsheet,
  Download,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import {
  RELEVANCE_VALUES,
  RELEVANCE_LABEL_SINGULAR,
  groupByRelevance,
} from "@/lib/relevance";
import { exportTripsToExcel, importTripsFromExcel } from "@/lib/trip-excel";
import { HeicImage } from "@/components/HeicImage";
import { useTripCovers } from "@/lib/covers";
import { CopySharedButton } from "@/components/CopySharedButton";

export const Route = createFileRoute("/_authenticated/trips/")({
  validateSearch: (search: Record<string, unknown>): { new?: boolean } => ({ new: search.new === true || search.new === "true" || undefined }),
  head: () => ({ meta: [{ title: "Viajes · Atlas" }] }),
  component: TripsPage,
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

function normalizeTripName(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function TripsPage() {
  const { new: openNew } = Route.useSearch();
  const qc = useQueryClient();

  const [open, setOpen] = useState(openNew);
  const [sortBy, setSortBy] = useState<
    "date" | "dateAsc" | "status" | "countries"
  >("date");
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

  const excelRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    try {
      await exportTripsToExcel();
      toast.success("Exportado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al exportar");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;

    try {
      const res = await importTripsFromExcel(f);
      toast.success(`${res.trips} viajes y ${res.cities} ciudades importados`);
      qc.invalidateQueries({ queryKey: ["trips"] });
      qc.invalidateQueries({ queryKey: ["cities"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al importar");
    }

    if (excelRef.current) excelRef.current.value = "";
  };

  const { data: trips, isLoading } = useQuery({
    queryKey: ["trips"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      const { data: accessRows, error: accessError } = await supabase
        .from("resource_access")
        .select("resource_id")
        .eq("resource_type", "trip")
        .eq("grantee_user_id", user.id);
      if (accessError) throw accessError;
      const sharedIds = (accessRows ?? []).map((row) => row.resource_id);
      const visibilityFilter = [`user_id.eq.${user.id}`, ...(sharedIds.length ? [`id.in.(${sharedIds.join(",")})`] : [])].join(",");

      const { data, error } = await supabase
        .from("trips")
        .select("*")
        .or(visibilityFilter)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const rows = data ?? [];
      const ownNames = new Set(rows.filter((row: any) => row.user_id === user.id).map((row: any) => normalizeTripName(row.name)));
      return rows
        .filter((row: any) => row.user_id === user.id || !ownNames.has(normalizeTripName(row.name)))
        .map((row: any) => ({ ...row, __shared: row.user_id !== user.id && sharedIds.includes(row.id) }));
    },
  });

  const { data: covers } = useTripCovers();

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

    const q = query.trim().toLowerCase();

    if (q) {
      out = out.filter((t) => {
        const year = t.start_date
          ? String(new Date(t.start_date).getFullYear())
          : "";

        const endYear = t.end_date
          ? String(new Date(t.end_date).getFullYear())
          : "";

        const countries = getCountriesText(t).toLowerCase();
        const status = (STATUS_LABEL[t.status] ?? "").toLowerCase();

        return (
          (t.name ?? "").toLowerCase().includes(q) ||
          countries.includes(q) ||
          status.includes(q) ||
          year.includes(q) ||
          endYear.includes(q)
        );
      });
    }

    if (sortBy === "status") {
      return out.slice().sort(
        (a, b) =>
          (STATUS_ORDER[a.status] ?? 9) -
            (STATUS_ORDER[b.status] ?? 9) ||
          dateKey(b) - dateKey(a)
      );
    }

    if (sortBy === "dateAsc") {
      return out.slice().sort((a, b) => dateKey(a) - dateKey(b));
    }

    if (sortBy === "countries") {
      return out.slice().sort((a, b) => {
        const countryCompare = getPrimaryCountry(a).localeCompare(
          getPrimaryCountry(b),
          "es",
          { sensitivity: "base" }
        );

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
        .sort(([a], [b]) =>
          a.localeCompare(b, "es", { sensitivity: "base" })
        )
        .map(([country, items]) => ({
          key: country,
          label: country,
          items,
        }));
    }

    return groupByRelevance(visible);
  }, [visible, sortBy]);

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const payload = {
      user_id: user.id,
      name: String(fd.get("name") || "").slice(0, 120),
      countries: String(fd.get("countries") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      start_date: (fd.get("start_date") as string) || null,
      end_date: (fd.get("end_date") as string) || null,
      description: String(fd.get("description") || "").slice(0, 2000),
      budget: fd.get("budget") ? Number(fd.get("budget")) : null,
      status: ((fd.get("status") as string) || "planned") as
        | "planned"
        | "ongoing"
        | "finished",
      visibility: ((fd.get("visibility") as string) || "private") as
        | "private"
        | "public",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
    };

    (payload as any).veces_visitado =
      fd.get("veces_visitado") !== null &&
      String(fd.get("veces_visitado")) !== ""
        ? Number(fd.get("veces_visitado"))
        : payload.status === "planned"
          ? 0
          : 1;

    (payload as any).km_avion = fd.get("km_avion")
      ? Number(fd.get("km_avion"))
      : 0;

    const { error } = await supabase.from("trips").insert(payload);

    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Viaje creado");
      qc.invalidateQueries({ queryKey: ["trips"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
            Biblioteca
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold">
            Tus viajes
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleImport}
          />

          <Button
            size="sm"
            variant="outline"
            onClick={() => excelRef.current?.click()}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Importar Excel
          </Button>

          <Button size="sm" variant="outline" onClick={handleExport}>
            <Download className="h-4 w-4" />
            Exportar Excel
          </Button>

          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="shadow-warm">
                <Plus className="h-4 w-4" />
                Nuevo viaje
              </Button>
            </DialogTrigger>

              <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  Nuevo viaje
                </DialogTitle>
              </DialogHeader>

              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <Label htmlFor="name">Nombre</Label>
                  <Input
                    id="name"
                    name="name"
                    required
                    maxLength={120}
                    placeholder="Ruta por Escocia"
                  />
                </div>

                <div>
                  <Label htmlFor="countries">
                    Países separados por coma
                  </Label>
                  <Input
                    id="countries"
                    name="countries"
                    placeholder="Reino Unido, Escocia"
                    maxLength={200}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="start_date">Inicio</Label>
                    <Input id="start_date" name="start_date" type="date" />
                  </div>

                  <div>
                    <Label htmlFor="end_date">Fin</Label>
                    <Input id="end_date" name="end_date" type="date" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="budget">Presupuesto (€)</Label>
                    <Input
                      id="budget"
                      name="budget"
                      type="number"
                      min="0"
                      step="0.01"
                    />
                  </div>

                  <div>
                    <Label htmlFor="status">Estado</Label>
                    <Select name="status" defaultValue="planned">
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="planned">Planificado</SelectItem>
                        <SelectItem value="ongoing">En curso</SelectItem>
                        <SelectItem value="finished">Finalizado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="veces_visitado">
                      Veces visitado el país
                    </Label>
                    <Input
                      id="veces_visitado"
                      name="veces_visitado"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="1"
                    />
                  </div>

                  <div>
                    <Label htmlFor="km_avion">
                      Km en avión en el país
                    </Label>
                    <Input
                      id="km_avion"
                      name="km_avion"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="0"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="visibility">Visibilidad</Label>
                  <Select name="visibility" defaultValue="private">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="private">
                        Privado solo tú y usuarios invitados
                      </SelectItem>
                      <SelectItem value="public">
                        Público visible para cualquiera
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="relevance">Categoría</Label>
                  <Select name="relevance" defaultValue="otros">
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RELEVANCE_VALUES.map((v) => (
                        <SelectItem key={v} value={v}>
                          {RELEVANCE_LABEL_SINGULAR[v]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="description">Descripción</Label>
                  <Textarea
                    id="description"
                    name="description"
                    rows={3}
                    maxLength={2000}
                  />
                </div>

                <Button type="submit" className="w-full">
                  Crear viaje
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por año, país, nombre o estado…"
            className="pl-9"
          />
        </div>

        <Select
          value={sortBy}
          onValueChange={(v) =>
            setSortBy(v as "date" | "dateAsc" | "status" | "countries")
          }
        >
          <SelectTrigger className="sm:w-64">
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="date">
              Ordenar por fecha reciente
            </SelectItem>

            <SelectItem value="dateAsc">
              Ordenar por fecha creciente
            </SelectItem>

            <SelectItem value="status">
              Ordenar por estado del viaje
            </SelectItem>

            <SelectItem value="countries">
              Ordenar por país
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Cargando…</p>
      ) : visible.length > 0 ? (
        <div className="space-y-10">
          {groups.map((group) => (
            <section key={group.key}>
              <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">
                {group.label}
              </h2>

              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {group.items.map((t: any) => {
                  const coverPath = covers?.[t.id];

                  return (
                    <Link
                      key={t.id}
                      to="/trips/$id"
                      params={{ id: t.id }}
                      className="group relative aspect-[16/10] overflow-hidden rounded-2xl border border-border bg-secondary shadow-soft transition-all hover:-translate-y-1 hover:shadow-warm"
                    >
                      {coverPath ? (
                        <HeicImage
                          storagePath={coverPath}
                          alt={t.name}
                          className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : t.cover_url ? (
                        <img
                          src={t.cover_url}
                          alt={t.name}
                          className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-secondary to-clay text-primary">
                          <Plane className="h-10 w-10" />
                        </div>
                      )}

                      <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/35 to-ink/10" />

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate({ to: "/trip-overview/$id", params: { id: t.id } });
                        }}
                        className="absolute right-3 top-3 z-20 rounded-full bg-cream/90 px-2.5 py-1 text-xs font-medium text-ink shadow hover:bg-cream"
                      >
                        Lo principal
                      </button>

                      {t.__shared && (
                        <div className="absolute bottom-3 right-3 z-20">
                          <CopySharedButton kind="trip" id={t.id} onCopied={() => qc.invalidateQueries({ queryKey: ["trips"] })} />
                        </div>
                      )}

                      <div className="relative z-10 flex h-full flex-col justify-between p-5 text-cream">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLOR[t.status]}`}
                          >
                            {STATUS_LABEL[t.status]}
                          </span>

                        </div>

                        <div className="flex items-end justify-between gap-3">
                          <div className="min-w-0">
                          <h3 className="font-display text-xl font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                            {t.name}
                          </h3>

                          {t.countries?.length > 0 && (
                            <p className="mt-1 flex items-center gap-1 text-sm text-cream/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                              <MapPin className="h-3.5 w-3.5" />
                              {t.countries.join(" · ")}
                            </p>
                          )}
                          </div>

                          {t.start_date && (
                            <span className="shrink-0 rounded-full bg-ink/50 px-2 py-0.5 text-xs text-cream/90">
                              {new Date(t.start_date).getFullYear()}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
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
              : "Tu biblioteca está vacía. Crea tu primer viaje para empezar."}
          </p>
        </div>
      )}
    </div>
  );
}
