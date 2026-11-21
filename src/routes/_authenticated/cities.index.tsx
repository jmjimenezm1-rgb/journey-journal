import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { geocodeCity } from "@/lib/geocode.functions";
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
  Plus,
  MapPin,
  Sun,
  Coins,
  Languages,
  Clock,
  FileSpreadsheet,
  Download,
  Search,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HeicImage } from "@/components/HeicImage";
import { useCityCovers } from "@/lib/covers";
import { norm } from "@/lib/profile-stats";
import { toast } from "sonner";
import { RELEVANCE_VALUES, RELEVANCE_LABEL_SINGULAR, groupByRelevance } from "@/lib/relevance";
import { GooglePlacePicker } from "@/components/GooglePlacePicker";
import type { PlaceSuggestion } from "@/lib/places.functions";
import { exportCitiesToExcel, importCitiesFromExcel } from "@/lib/city-excel";
import { CopySharedButton } from "@/components/CopySharedButton";

export const Route = createFileRoute("/_authenticated/cities/")({
  validateSearch: (search: Record<string, unknown>) => ({
    new: search.new === true || search.new === "true",
    trip: typeof search.trip === "string" ? search.trip : undefined,
  }),
  head: () => ({ meta: [{ title: "Ciudades · Atlas" }] }),
  component: CitiesPage,
});

function normalizeCityName(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function CitiesPage() {
  const { new: openNew, trip: returnTripId } = Route.useSearch();
  const qc = useQueryClient();
  const [open, setOpen] = useState(openNew);
  const [gPlace, setGPlace] = useState<PlaceSuggestion | null>(null);
  const [duplicateCities, setDuplicateCities] = useState<any[]>([]);
  const [pendingCityPayload, setPendingCityPayload] = useState<any | null>(null);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const runGeocode = useServerFn(geocodeCity);
  const excelRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"date" | "country" | "city">("city");
  const navigate = useNavigate();

  const finishCreation = async (cityId: string) => {
    if (!returnTripId) return;

    const { data: lastRow, error: lastRowError } = await supabase
      .from("trip_cities")
      .select("position")
      .eq("trip_id", returnTripId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastRowError) {
      toast.error(lastRowError.message);
      return;
    }

    const { error: linkError } = await supabase.from("trip_cities").insert({
      trip_id: returnTripId,
      city_id: cityId,
      position: Number(lastRow?.position ?? -1) + 1,
    });
    if (linkError && linkError.code !== "23505") {
      toast.error(linkError.message);
      return;
    }

    toast.success("Ciudad añadida al viaje");
    navigate({ to: "/trips/$id", params: { id: returnTripId } });
  };

  const handleExport = async () => {
    try {
      await exportCitiesToExcel();
      toast.success("Exportado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al exportar");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;

    try {
      const res = await importCitiesFromExcel(f);
      toast.success(`${res.cities} ciudades y ${res.items} elementos importados`);
      qc.invalidateQueries({ queryKey: ["cities"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al importar");
    }

    if (excelRef.current) excelRef.current.value = "";
  };

  const { data: cities } = useQuery({
    queryKey: ["cities"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return [];

      const { data: accessRows, error: accessError } = await supabase
        .from("resource_access")
        .select("resource_id")
        .eq("resource_type", "city")
        .eq("grantee_user_id", user.id);
      if (accessError) throw accessError;
      const sharedIds = (accessRows ?? []).map((row) => row.resource_id);
      const visibilityFilter = [
        `user_id.eq.${user.id}`,
        ...(sharedIds.length ? [`id.in.(${sharedIds.join(",")})`] : []),
      ].join(",");

      const { data, error } = await supabase
        .from("cities")
        .select(
          "id,user_id,name,country,description,best_season,currency,language,recommended_days,cover_url,relevance,visibility,created_at,copied_from_city_id,lat,lng,address",
        )
        .or(visibilityFilter)
        //si quieron mostrar las ciudades propias y las públicas incluir
        //.or(`user_id.eq.${user.id},visibility.eq.public`)
        .order("name");

      if (error) throw error;

      const rows = data ?? [];
      const ownNames = new Set(
        rows
          .filter((row: any) => row.user_id === user.id)
          .map((row: any) => normalizeCityName(row.name)),
      );
      return rows
        .filter((row: any) => row.user_id === user.id || !ownNames.has(normalizeCityName(row.name)))
        .map((row: any) => ({
          ...row,
          __shared: row.user_id !== user.id && sharedIds.includes(row.id),
        }));
    },
  });

  const { data: covers } = useCityCovers(cities ?? undefined);

  // Años en los que se visitó cada ciudad, a partir de los viajes que la incluyen
  const cityIds = cities?.map((city) => city.id) ?? [];
  const { data: cityYears } = useQuery({
    queryKey: ["city-years", cityIds],
    enabled: cityIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("trip_cities")
        .select("city_id,trips:trip_id(start_date)")
        .in("city_id", cityIds);

      const map: Record<string, string[]> = {};

      for (const r of (data ?? []) as any[]) {
        const d = r.trips?.start_date;

        if (!r.city_id || !d) continue;

        const y = String(new Date(d).getFullYear());

        if (!(map[r.city_id] ??= []).includes(y)) {
          map[r.city_id].push(y);
        }
      }

      return map;
    },
  });

  const visible = useMemo(() => {
    let out = (cities ?? []) as any[];

    const q = norm(query);

    if (q) {
      out = out.filter((c) => {
        const years = (cityYears?.[c.id] ?? []).join(" ");

        return norm(c.name).includes(q) || norm(c.country).includes(q) || years.includes(q);
      });
    }

    const yearOf = (c: any) => Math.max(0, ...(cityYears?.[c.id] ?? []).map(Number), 0);

    return out.slice().sort((a, b) => {
      if (sortBy === "country") {
        return (
          (a.country ?? "").localeCompare(b.country ?? "", "es", {
            sensitivity: "base",
          }) ||
          (a.name ?? "").localeCompare(b.name ?? "", "es", {
            sensitivity: "base",
          })
        );
      }

      if (sortBy === "date") {
        return (
          yearOf(b) - yearOf(a) ||
          new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime() ||
          (a.name ?? "").localeCompare(b.name ?? "", "es", {
            sensitivity: "base",
          })
        );
      }

      return (a.name ?? "").localeCompare(b.name ?? "", "es", {
        sensitivity: "base",
      });
    });
  }, [cities, cityYears, query, sortBy]);

  const groups = useMemo(() => {
    const yearOf = (c: any) => Math.max(0, ...(cityYears?.[c.id] ?? []).map(Number), 0);

    if (sortBy === "date") {
      const yearMap = new Map<string, any[]>();

      visible.forEach((city) => {
        const year = yearOf(city);
        const label = year > 0 ? String(year) : "Sin año";

        if (!yearMap.has(label)) {
          yearMap.set(label, []);
        }

        yearMap.get(label)?.push(city);
      });

      return Array.from(yearMap.entries())
        .sort(([a], [b]) => {
          if (a === "Sin año") return 1;
          if (b === "Sin año") return -1;
          return Number(b) - Number(a);
        })
        .map(([year, items]) => ({
          key: year,
          label: year,
          items,
        }));
    }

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
  }, [visible, sortBy, cityYears]);

  const createCityAfterConfirmation = async (payload: any) => {
    const { data: inserted, error } = await supabase
      .from("cities")
      .insert(payload)
      .select("id")
      .single();

    if (error) throw error;

    if (inserted?.id) {
      runGeocode({ data: { id: inserted.id } })
        .then(() => qc.invalidateQueries({ queryKey: ["cities-map"] }))
        .catch(() => {});
    }

    toast.success("Ciudad añadida");
    qc.invalidateQueries({ queryKey: ["cities"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
    qc.invalidateQueries({ queryKey: ["cities-map"] });
    qc.invalidateQueries({ queryKey: ["cities-options"] });
    if (inserted?.id) await finishCreation(inserted.id);
    setGPlace(null);
    setOpen(false);
    setDuplicatesOpen(false);
    setPendingCityPayload(null);
    setDuplicateCities([]);
  };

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
      country: String(fd.get("country") || "").slice(0, 80),
      description: String(fd.get("description") || "").slice(0, 2000),
      best_season: String(fd.get("best_season") || "").slice(0, 80) || null,
      climate: String(fd.get("climate") || "").slice(0, 80) || null,
      language: String(fd.get("language") || "").slice(0, 80) || null,
      currency: String(fd.get("currency") || "").slice(0, 40) || null,
      cost_level: String(fd.get("cost_level") || "").slice(0, 40) || null,
      recommended_days: fd.get("recommended_days") ? Number(fd.get("recommended_days")) : null,
      visibility: ((fd.get("visibility") as string) || "public") as "private" | "public",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      ...(gPlace
        ? {
            lat: gPlace.lat,
            lng: gPlace.lng,
            address: gPlace.address,
            google_place_id: gPlace.id,
            google_maps_url: gPlace.googleMapsUri,
            google_rating: gPlace.rating,
          }
        : {}),
    };

    const normalizedName = normalizeCityName(payload.name);
    const { data: existingCities, error: lookupError } = await supabase
      .from("cities")
      .select("id, name, country")
      .eq("user_id", user.id)
      .order("name");

    if (lookupError) {
      toast.error(lookupError.message);
      return;
    }

    const matches = (existingCities ?? []).filter((existing: any) => {
      const existingName = normalizeCityName(existing.name);
      return Boolean(
        normalizedName &&
        existingName &&
        (existingName.includes(normalizedName) || normalizedName.includes(existingName)),
      );
    });

    if (matches.length > 0) {
      setDuplicateCities(matches);
      setPendingCityPayload(payload);
      setOpen(false);
      setDuplicatesOpen(true);
      return;
    }

    const { data: inserted, error } = await supabase
      .from("cities")
      .insert(payload)
      .select("id")
      .single();

    if (error) {
      toast.error(error.message);
    } else {
      if (inserted?.id) {
        runGeocode({ data: { id: inserted.id } })
          .then(() => qc.invalidateQueries({ queryKey: ["cities-map"] }))
          .catch(() => {});
      }

      toast.success("Ciudad añadida");
      qc.invalidateQueries({ queryKey: ["cities"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      qc.invalidateQueries({ queryKey: ["cities-map"] });
      qc.invalidateQueries({ queryKey: ["cities-options"] });
      if (inserted?.id) await finishCreation(inserted.id);
      setGPlace(null);
      setOpen(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Destinos</p>
          <h1 className="mt-2 font-display text-4xl font-bold">Ciudades</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleImport}
          />

          <Button size="sm" variant="outline" onClick={() => excelRef.current?.click()}>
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
                Nueva ciudad
              </Button>
            </DialogTrigger>

            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Nueva ciudad</DialogTitle>
              </DialogHeader>

              <form onSubmit={handleCreate} className="space-y-4">
                <GooglePlacePicker
                  label="Importar desde Google Maps (opcional)"
                  placeholder="Buscar ciudad en Google…"
                  onSelect={(p) => {
                    setGPlace(p);

                    const nameInput = document.getElementById("name") as HTMLInputElement | null;

                    const countryInput = document.getElementById(
                      "country",
                    ) as HTMLInputElement | null;

                    if (nameInput && !nameInput.value) {
                      nameInput.value = p.name;
                    }

                    if (countryInput && !countryInput.value && p.country) {
                      countryInput.value = p.country;
                    }
                  }}
                />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="name">Nombre</Label>
                    <Input id="name" name="name" required maxLength={120} />
                  </div>

                  <div>
                    <Label htmlFor="country">País</Label>
                    <Input id="country" name="country" required maxLength={80} />
                  </div>
                </div>

                <div>
                  <Label htmlFor="description">Descripción</Label>
                  <Textarea id="description" name="description" rows={3} maxLength={2000} />
                </div>

                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <div>
                    <Label htmlFor="best_season">Mejor época</Label>
                    <Input
                      id="best_season"
                      name="best_season"
                      maxLength={80}
                      placeholder="Primavera"
                    />
                  </div>

                  <div>
                    <Label htmlFor="climate">Clima</Label>
                    <Input id="climate" name="climate" maxLength={80} placeholder="Mediterráneo" />
                  </div>

                  <div>
                    <Label htmlFor="language">Idioma</Label>
                    <Input id="language" name="language" maxLength={80} />
                  </div>

                  <div>
                    <Label htmlFor="currency">Moneda</Label>
                    <Input id="currency" name="currency" maxLength={40} placeholder="EUR" />
                  </div>

                  <div>
                    <Label htmlFor="cost_level">Coste</Label>
                    <Input id="cost_level" name="cost_level" maxLength={40} placeholder="Medio" />
                  </div>

                  <div>
                    <Label htmlFor="recommended_days">Días recomendados</Label>
                    <Input
                      id="recommended_days"
                      name="recommended_days"
                      type="number"
                      min="1"
                      max="365"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="visibility">Visibilidad</Label>
                  <select
                    id="visibility"
                    name="visibility"
                    defaultValue="public"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="private">Privada (solo tú y usuarios invitados)</option>
                    <option value="public">Pública (visible para cualquiera)</option>
                  </select>
                </div>

                <div>
                  <Label htmlFor="relevance">Categoría</Label>
                  <select
                    id="relevance"
                    name="relevance"
                    defaultValue="otros"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    {RELEVANCE_VALUES.map((v) => (
                      <option key={v} value={v}>
                        {RELEVANCE_LABEL_SINGULAR[v]}
                      </option>
                    ))}
                  </select>
                </div>

                <Button type="submit" className="w-full">
                  Añadir ciudad
                </Button>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Posibles ciudades duplicadas</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Ya existen ciudades con un nombre igual o parcialmente coincidente, sin distinguir
                  acentos:
                </p>
                <div className="max-h-60 space-y-2 overflow-y-auto rounded-md border border-border p-3">
                  {duplicateCities.map((city) => (
                    <div key={city.id} className="rounded-md bg-secondary/50 px-3 py-2 text-sm">
                      <span className="font-medium">{city.name}</span>
                      {city.country && (
                        <span className="text-muted-foreground"> · {city.country}</span>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  ¿Quieres registrar de todos modos la nueva ciudad?
                </p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setDuplicatesOpen(false);
                      setPendingCityPayload(null);
                      setDuplicateCities([]);
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    onClick={() =>
                      pendingCityPayload && void createCityAfterConfirmation(pendingCityPayload)
                    }
                  >
                    Registrar nueva ciudad
                  </Button>
                </div>
              </div>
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
            placeholder="Buscar por ciudad, país o año…"
            className="pl-9"
          />
        </div>

        <Select value={sortBy} onValueChange={(v) => setSortBy(v as "date" | "country" | "city")}>
          <SelectTrigger className="sm:w-56">
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="city">Ordenar por ciudad</SelectItem>
            <SelectItem value="date">Ordenar por fecha</SelectItem>
            <SelectItem value="country">Ordenar por país</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {visible.length > 0 ? (
        <div className="space-y-10">
          {groups.map((group) => (
            <section key={group.key}>
              <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">
                {group.label}
              </h2>

              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {group.items.map((c: any) => {
                  const coverPath = covers?.[c.id];
                  const hasCover = Boolean(coverPath || c.cover_url);

                  return (
                    <Link
                      key={c.id}
                      to="/cities/$id"
                      params={{ id: c.id }}
                      search={{ tab: undefined } as any}
                      className="group relative block overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-warm"
                    >
                      {c.cover_url ? (
                        <img
                          src={c.cover_url}
                          alt={c.name}
                          className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : coverPath ? (
                        <HeicImage
                          storagePath={coverPath}
                          alt={c.name}
                          className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : null}

                      {hasCover && (
                        <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/60 to-ink/30" />
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate({ to: "/city-overview/$id", params: { id: c.id } });
                        }}
                        className="absolute right-3 top-3 z-20 rounded-full bg-cream/90 px-2.5 py-1 text-xs font-medium text-ink shadow hover:bg-cream"
                      >
                        Lo principal
                      </button>

                      {c.__shared && (
                        <div className="absolute bottom-3 right-3 z-20">
                          <CopySharedButton
                            kind="city"
                            id={c.id}
                            onCopied={() => qc.invalidateQueries({ queryKey: ["cities"] })}
                          />
                        </div>
                      )}

                      <div
                        className={`relative z-10 ${hasCover ? "text-cream drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" : ""}`}
                      >
                        <h3 className="font-display text-2xl font-semibold">{c.name}</h3>

                        <p
                          className={`mt-0.5 flex items-center gap-1 text-sm ${hasCover ? "text-cream/85" : "text-muted-foreground"}`}
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {c.country}
                        </p>

                        {c.description && (
                          <p
                            className={`mt-3 text-sm line-clamp-3 ${hasCover ? "text-cream/90" : "text-foreground/80"}`}
                          >
                            {c.description}
                          </p>
                        )}

                        <div
                          className={`mt-4 grid grid-cols-2 gap-2 text-xs ${hasCover ? "text-cream/85" : "text-muted-foreground"}`}
                        >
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
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <MapPin className="mx-auto h-10 w-10 text-muted-foreground" />

          <p className="mt-4 text-muted-foreground">Aún no has añadido ciudades.</p>
        </div>
      )}
    </div>
  );
}
