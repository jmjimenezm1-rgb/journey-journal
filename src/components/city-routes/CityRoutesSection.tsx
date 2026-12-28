import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_PLACE_CATEGORY, placeCategoryLabel } from "@/lib/place-categories";
import { normalizeRestaurantCategory, restaurantCategoryLabel } from "@/lib/restaurant-categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ArrowDown, ArrowUp, Clock, FileDown, Globe, List, Lock, Map as MapIcon, Pencil,
  Plus, Route as RouteIcon, Sparkles, Trash2, Wand2, X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildDirectionsUrl, dayTotals, exportRoutePDF, fetchCityRoutes, formatMinutes, kindLabel,
  type CityRoute, type RouteDay, type StopKind,
} from "@/lib/city-routes";
import { useAIManager } from "@/lib/ai-manager/store";
import { ROUTES_PROMPT } from "@/lib/city-routes-prompt";
import { PointsMap } from "@/components/overview/PointsMap";

interface CatalogItem { id: string; name: string; kind: StopKind; category?: string | null }

function norm(s: string) {
  return (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function extractJson(text: string): any | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fence ? fence[1]! : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

export function CityRoutesSection({
  cityId, cityName, country, canEdit, canUseAi = false, initialRouteId, initialAiOpen = false, hideEmptyMessage = false,
}: { cityId: string; cityName: string; country?: string | null; canEdit: boolean; canUseAi?: boolean; initialRouteId?: string | null; initialAiOpen?: boolean; hideEmptyMessage?: boolean }) {
  const qc = useQueryClient();
  const [newOpen, setNewOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(initialAiOpen);
  useEffect(() => {
    if (initialAiOpen) setAiOpen(true);
  }, [initialAiOpen]);

  const { data: routes } = useQuery({
    queryKey: ["city-routes", cityId],
    queryFn: () => fetchCityRoutes(cityId),
  });

  const { data: catalog } = useQuery({
    queryKey: ["city-route-catalog", cityId],
    queryFn: async (): Promise<CatalogItem[]> => {
      const [p, r, h] = await Promise.all([
        supabase.from("places").select("id, name, category").eq("city_id", cityId).order("name"),
        supabase.from("restaurants").select("id, name, cuisine").eq("city_id", cityId).order("name"),
        supabase.from("hotels").select("id, name").eq("city_id", cityId).order("name"),
      ]);
      return [
        ...((p.data ?? []) as any[]).map((x) => ({ id: x.id, name: x.name, kind: "place" as const, category: placeCategoryLabel(x.category) })),
        ...((r.data ?? []) as any[]).map((x) => ({ id: x.id, name: x.name, kind: "restaurant" as const, category: restaurantCategoryLabel(x.cuisine) })),
        ...((h.data ?? []) as any[]).map((x) => ({ id: x.id, name: x.name, kind: "hotel" as const })),
      ];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["city-routes", cityId] });
    qc.invalidateQueries({ queryKey: ["city-route-catalog", cityId] });
    qc.invalidateQueries({ queryKey: ["places", cityId] });
    qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
    qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-2">
          {canUseAi && <Button variant="outline" onClick={() => setAiOpen(true)}><Sparkles className="h-4 w-4" /> Ruta automática (IA)</Button>}
          <Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Nueva ruta manual</Button>
        </div>
      )}

      {routes && routes.length > 0 ? (
        <div className="space-y-4">
          {routes.map((r) => (
            <RouteCard key={r.id} route={r} cityId={cityId} cityName={cityName} country={country}
              canEdit={canEdit} canUseAi={canUseAi} catalog={catalog ?? []} onChanged={invalidate} initialOpen={r.id === initialRouteId} />
          ))}
        </div>
      ) : hideEmptyMessage ? null : (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <RouteIcon className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">Aún no hay rutas para esta ciudad.</p>
        </div>
      )}

      <ManualRouteDialog open={newOpen} onOpenChange={setNewOpen} cityId={cityId} catalog={catalog ?? []} onDone={invalidate} />
      <AIRouteDialog open={aiOpen && canUseAi} onOpenChange={setAiOpen} cityId={cityId} cityName={cityName} country={country}
        catalog={catalog ?? []} onDone={invalidate} />
    </div>
  );
}

/* ---------------- Route card ---------------- */

function RouteCard({
  route, cityId, cityName, country, canEdit, canUseAi, catalog, onChanged, initialOpen,
}: {
  route: CityRoute; cityId: string; cityName: string; country?: string | null;
  canEdit: boolean; canUseAi: boolean; catalog: CatalogItem[]; onChanged: () => void; initialOpen?: boolean;
}) {
  const [detail, setDetail] = useState(Boolean(initialOpen));
  const [editing, setEditing] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const { runModule } = useAIManager();

  const allStops = useMemo(() => route.days.flatMap((d) => d.stops), [route]);
  const totalMin = allStops.reduce((a, s) => a + (s.duracion_min ?? 0), 0);
  const totalCost = allStops.reduce((a, s) => a + (s.coste_estimado ?? 0), 0);

  const openMap = () => {
    const url = buildDirectionsUrl(allStops);
    if (!url) return toast.error("La ruta no tiene paradas con ubicación");
    window.open(url, "_blank", "noopener");
  };

  const remove = async () => {
    if (!confirm("¿Eliminar esta ruta?")) return;
    const { error } = await supabase.from("city_routes").delete().eq("id", route.id);
    if (error) return toast.error(error.message);
    toast.success("Ruta eliminada");
    onChanged();
  };

  const toggleVisibility = async () => {
    const next = route.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("city_routes").update({ visibility: next }).eq("id", route.id);
    if (error) return toast.error(error.message);
    onChanged();
  };

  const optimize = async () => {
    setOptimizing(true);
    try {
      const input = [
        `Ciudad: ${cityName}${country ? `, ${country}` : ""}`,
        `Ruta actual: ${route.title} (${route.num_days} día/s)`,
        "Paradas actuales (con día asignado):",
        ...route.days.flatMap((d) => d.stops.map((s) =>
          `- Día ${d.day_number} · ${s.target?.name ?? "?"} (${s.target?.kind ?? "place"})${s.duracion_min ? `, ${s.duracion_min} min` : ""}${s.target?.address ? `, ${s.target.address}` : ""}`)),
        "",
        `Tarea: OPTIMIZA esta ruta reordenando las paradas por proximidad geográfica y tiempo disponible, repartiéndolas en ${route.num_days} día(s). Incluye propuestas de comida y cena usando los restaurantes disponibles. NO inventes lugares nuevos: usa solo los listados.`,
      ].join("\n");
      const res = await runModule({ module: "rutas", input, fallbackPrompt: ROUTES_PROMPT });
      if (res.status === "error") return toast.error(res.response);
      const json = extractJson(res.response);
      if (!json?.dias) return toast.error("La IA no devolvió una ruta válida");
      await replaceRouteContent(route, json, catalog, cityId, false);
      toast.success("Ruta optimizada");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al optimizar");
    } finally { setOptimizing(false); }
  };

  return (
    <article className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold">{route.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {route.num_days} día(s) · {allStops.length} parada(s) · <Clock className="inline h-3 w-3" /> {formatMinutes(totalMin)}
            {totalCost > 0 && ` · ${totalCost.toFixed(2)}`}
            {route.generated_by_ai && " · generada con IA"}
          </p>
          {route.notes && <p className="mt-2 text-sm text-foreground/80">{route.notes}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button size="icon" variant="ghost" title="Ver en Google Maps" onClick={openMap}><MapIcon className="h-4 w-4" /></Button>
          <Button size="icon" variant="ghost" title="Ver detalle" onClick={() => setDetail((v) => !v)}><List className="h-4 w-4" /></Button>
          {canEdit && <Button size="icon" variant="ghost" title="Editar ruta" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /></Button>}
          {canEdit && canUseAi && <Button size="icon" variant="ghost" title="Optimizar con IA" disabled={optimizing} onClick={optimize}><Wand2 className="h-4 w-4" /></Button>}
          <Button size="icon" variant="ghost" title="Descargar PDF" onClick={() => exportRoutePDF(route, cityName)}><FileDown className="h-4 w-4" /></Button>
          {canEdit && (
            <Button size="icon" variant="ghost" title={route.visibility === "public" ? "Pública" : "Privada"} onClick={toggleVisibility}>
              {route.visibility === "public" ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            </Button>
          )}
          {canEdit && <Button size="icon" variant="ghost" title="Eliminar" className="text-destructive" onClick={remove}><Trash2 className="h-4 w-4" /></Button>}
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {route.days.map((d) => (
          <DayBlock key={d.id} day={d} detail={detail} />
        ))}
      </div>

      {canEdit && (
        <RouteEditorDialog open={editing} onOpenChange={setEditing} route={route} catalog={catalog} onDone={onChanged} />
      )}
    </article>
  );
}

function DayBlock({ day, detail }: { day: RouteDay; detail: boolean }) {
  const t = dayTotals(day);
  const url = buildDirectionsUrl(day.stops);
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Día {day.day_number}{day.title ? ` · ${day.title}` : ""}</h4>
        <span className="text-xs text-muted-foreground">
          {formatMinutes(t.min)}{t.cost > 0 && ` · ${t.cost.toFixed(2)}`}
          {url && <> · <a href={url} target="_blank" rel="noreferrer" className="text-primary hover:underline">ruta en mapa</a></>}
        </span>
      </div>
      {day.notes && <p className="mt-1 text-xs text-muted-foreground">{day.notes}</p>}
      <ol className="mt-3 space-y-2">
        {day.stops.map((s, i) => (
          <li key={s.id} className="flex gap-3 rounded-lg border border-border/60 p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{s.target?.name ?? "(elemento eliminado)"}
                {s.target && <span className="ml-2 text-[10px] uppercase tracking-wider text-muted-foreground">{kindLabel(s.target.kind)}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {[s.hora_prevista, s.duracion_min ? formatMinutes(s.duracion_min) : null, s.coste_estimado ? `${s.coste_estimado}` : null, s.target?.category]
                  .filter(Boolean).join(" · ")}
              </p>
              {detail && (
                <div className="mt-2 space-y-1 text-xs text-foreground/80">
                  {s.target?.description && <p>{s.target.description}</p>}
                  {s.target?.horario && <p className="text-muted-foreground">Horario: {s.target.horario}</p>}
                  {s.target?.address && <p className="text-muted-foreground">{s.target.address}</p>}
                  {s.comentario && <p className="italic">{s.comentario}</p>}
                  {s.target?.google_maps_url && (
                    <a href={s.target.google_maps_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">Google Maps</a>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
        {day.stops.length === 0 && <li className="text-xs text-muted-foreground">Sin paradas.</li>}
      </ol>
    </div>
  );
}

/* ---------------- Editor ---------------- */

function RouteEditorDialog({
  open, onOpenChange, route, catalog, onDone,
}: { open: boolean; onOpenChange: (v: boolean) => void; route: CityRoute; catalog: CatalogItem[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const mapPoints = useMemo(
    () => route.days.flatMap((day) => day.stops).flatMap((stop) => {
      const lat = Number(stop.target?.lat);
      const lng = Number(stop.target?.lng);
      if (!stop.target || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
      return [{ id: stop.id, name: stop.target.name, lat, lng }];
    }),
    [route],
  );

  const move = async (dayId: string, index: number, dir: -1 | 1) => {
    const day = route.days.find((d) => d.id === dayId);
    if (!day) return;
    const ordered = [...day.stops];
    const target = index + dir;
    if (target < 0 || target >= ordered.length) return;
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved!);
    setBusy(true);
    for (let i = 0; i < ordered.length; i++) {
      const { error } = await supabase.from("city_route_stops").update({ position: i }).eq("id", ordered[i]!.id);
      if (error) { setBusy(false); return toast.error(error.message); }
    }
    setBusy(false);
    onDone();
  };

  const removeStop = async (dayId: string, id: string) => {
    setBusy(true);
    const { error } = await supabase.from("city_route_stops").delete().eq("id", id);
    if (error) { setBusy(false); return toast.error(error.message); }
    const day = route.days.find((d) => d.id === dayId);
    const rest = (day?.stops ?? []).filter((s) => s.id !== id);
    for (let i = 0; i < rest.length; i++) {
      await supabase.from("city_route_stops").update({ position: i }).eq("id", rest[i]!.id);
    }
    setBusy(false);
    toast.success("Parada eliminada");
    onDone();
  };

  const removeDay = async (dayId: string) => {
    if (!confirm("¿Eliminar este día y todas sus paradas?")) return;
    const { error } = await supabase.from("city_route_days").delete().eq("id", dayId);
    if (error) return toast.error(error.message);
    const remaining = route.days.filter((d) => d.id !== dayId);
    for (let i = 0; i < remaining.length; i++) {
      await supabase.from("city_route_days").update({ day_number: i + 1 }).eq("id", remaining[i]!.id);
    }
    await supabase.from("city_routes").update({ num_days: Math.max(remaining.length, 1) }).eq("id", route.id);
    toast.success("Día eliminado");
    onDone();
  };

  const addStop = async (dayId: string, value: string) => {
    const [kind, id] = value.split(":") as [StopKind, string];
    const day = route.days.find((d) => d.id === dayId)!;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const payload: any = {
      day_id: dayId, user_id: user.id,
      position: day.stops.length,
      duracion_min: kind === "restaurant" ? 90 : kind === "hotel" ? 0 : 60,
    };
    payload[`${kind === "place" ? "place" : kind}_id`] = id;
    const { error } = await supabase.from("city_route_stops").insert(payload);
    if (error) return toast.error(error.message);
    onDone();
  };

  const addDay = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const next = (route.days.at(-1)?.day_number ?? 0) + 1;
    const { error } = await supabase.from("city_route_days").insert({ route_id: route.id, user_id: user.id, day_number: next });
    if (error) return toast.error(error.message);
    await supabase.from("city_routes").update({ num_days: next }).eq("id", route.id);
    onDone();
  };

  const updateStopField = async (id: string, field: string, value: string) => {
    const parsed = value === "" ? null : field === "comentario" || field === "hora_prevista" ? value : Number(value);
    const { error } = await supabase.from("city_route_stops").update({ [field]: parsed } as any).eq("id", id);
    if (error) return toast.error(error.message);
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Editar ruta · {route.title}</DialogTitle></DialogHeader>
        <div className="mb-5">
          <PointsMap points={mapPoints} className="h-64 w-full rounded-xl border border-border" />
        </div>
        <div className="space-y-5">
          {route.days.map((d) => (
            <div key={d.id} className="rounded-xl border border-border p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-semibold">Día {d.day_number}</p>
                <Button size="icon" variant="ghost" className="text-destructive" title="Eliminar día" onClick={() => removeDay(d.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <ul className="space-y-2">
                {d.stops.map((s, i) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-2">
                    <span className="w-5 text-xs text-muted-foreground">{i + 1}</span>
                    <span className="min-w-[140px] flex-1 truncate text-sm">{s.target?.name ?? "(eliminado)"}</span>
                    <Input className="h-8 w-20" defaultValue={s.hora_prevista ?? ""} placeholder="10:00"
                      onBlur={(e) => updateStopField(s.id, "hora_prevista", e.target.value)} />
                    <Input className="h-8 w-20" type="number" min="0" defaultValue={s.duracion_min ?? ""} placeholder="min"
                      onBlur={(e) => updateStopField(s.id, "duracion_min", e.target.value)} />
                    <Input className="h-8 w-24" type="number" min="0" step="0.01" defaultValue={s.coste_estimado ?? ""} placeholder="coste"
                      onBlur={(e) => updateStopField(s.id, "coste_estimado", e.target.value)} />
                    <Button size="icon" variant="ghost" disabled={busy || i === 0} onClick={() => move(d.id, i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" disabled={busy || i === d.stops.length - 1} onClick={() => move(d.id, i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" disabled={busy} className="text-destructive" title="Quitar parada" onClick={() => removeStop(d.id, s.id)}><X className="h-4 w-4" /></Button>
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value=""
                  onChange={(e) => { if (e.target.value) addStop(d.id, e.target.value); }}>
                  <option value="">Añadir parada…</option>
                  {catalog.map((c) => (
                    <option key={`${c.kind}:${c.id}`} value={`${c.kind}:${c.id}`}>{kindLabel(c.kind)} · {c.name}</option>
                  ))}
                </select>
              </div>
            </div>
          ))}
          <Button variant="outline" onClick={addDay}><Plus className="h-4 w-4" /> Añadir día</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Manual creation ---------------- */

function ManualRouteDialog({
  open, onOpenChange, cityId, catalog, onDone,
}: { open: boolean; onOpenChange: (v: boolean) => void; cityId: string; catalog: CatalogItem[]; onDone: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const toggle = (key: string) =>
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sesión no válida");
      const numDays = Math.max(1, Number(fd.get("num_days") || 1));
      const { data: route, error } = await supabase.from("city_routes").insert({
        user_id: user.id, city_id: cityId,
        title: String(fd.get("title") || "Ruta").slice(0, 160),
        num_days: numDays,
        notes: String(fd.get("notes") || "").slice(0, 1000) || null,
        visibility: (String(fd.get("visibility") || "private")) as "private" | "public",
      }).select("id").single();
      if (error) throw error;

      const dayRows = Array.from({ length: numDays }, (_, i) => ({ route_id: route.id, user_id: user.id, day_number: i + 1 }));
      const { data: days, error: de } = await supabase.from("city_route_days").insert(dayRows).select("id, day_number");
      if (de) throw de;
      const firstDay = (days ?? []).sort((a: any, b: any) => a.day_number - b.day_number)[0];
      if (firstDay && selected.length) {
        const stops = selected.map((key, idx) => {
          const [kind, id] = key.split(":") as [StopKind, string];
          const row: any = { day_id: firstDay.id, user_id: user.id, position: idx, duracion_min: kind === "restaurant" ? 90 : kind === "hotel" ? 0 : 60 };
          row[`${kind}_id`] = id;
          return row;
        });
        const { error: se } = await supabase.from("city_route_stops").insert(stops);
        if (se) throw se;
      }
      toast.success("Ruta creada");
      setSelected([]);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al crear la ruta");
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Nueva ruta manual</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Título</Label><Input name="title" required maxLength={160} placeholder="Ruta del casco antiguo" /></div>
            <div><Label>Días</Label><Input name="num_days" type="number" min="1" max="30" defaultValue={1} /></div>
          </div>
          <div><Label>Notas</Label><Textarea name="notes" rows={2} maxLength={1000} /></div>
          <div>
            <Label>Visibilidad</Label>
            <select name="visibility" defaultValue="private" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
              <option value="private">Privada</option>
              <option value="public">Pública</option>
            </select>
          </div>
          <div>
            <Label>Paradas (día 1)</Label>
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {catalog.length === 0 && <p className="p-2 text-sm text-muted-foreground">Añade antes lugares, restaurantes u hoteles a la ciudad.</p>}
              {catalog.map((c) => {
                const key = `${c.kind}:${c.id}`;
                return (
                  <label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-secondary">
                    <input type="checkbox" checked={selected.includes(key)} onChange={() => toggle(key)} />
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{kindLabel(c.kind)}</span>
                    <span>{c.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={saving}>Crear ruta</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- AI creation ---------------- */

async function replaceRouteContent(
  route: { id: string; city_id?: string },
  json: any,
  catalog: CatalogItem[],
  cityId: string,
  allowNew: boolean,
) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sesión no válida");

  // wipe existing days (cascade removes stops)
  await supabase.from("city_route_days").delete().eq("route_id", route.id);

  const index = new Map(catalog.map((c) => [`${c.kind}|${norm(c.name)}`, c.id]));
  const looseIndex = new Map(catalog.map((c) => [norm(c.name), { id: c.id, kind: c.kind }]));

  const resolve = async (p: any): Promise<{ kind: StopKind; id: string } | null> => {
    const kind: StopKind = p.tipo === "restaurant" || p.tipo === "restaurante" ? "restaurant"
      : p.tipo === "hotel" || p.tipo === "alojamiento" ? "hotel" : "place";
    const key = `${kind}|${norm(p.nombre ?? "")}`;
    const hit = index.get(key) ?? undefined;
    if (hit) return { kind, id: hit };
    const loose = looseIndex.get(norm(p.nombre ?? ""));
    if (loose) return loose;
    if (!allowNew || !p.nombre) return null;

    const base: any = {
      user_id: user.id, city_id: cityId, name: String(p.nombre).slice(0, 160),
      address: p.direccion ?? null, google_maps_url: p.google_maps_url ?? null,
    };
    if (kind === "restaurant") {
      const { data } = await supabase.from("restaurants").insert({ ...base, visibility: "public", cuisine: normalizeRestaurantCategory(p.categoria), description: p.descripcion ?? null, horario: p.horario ?? null }).select("id").single();
      if (!data) return null;
      index.set(key, data.id); return { kind, id: data.id };
    }
    if (kind === "hotel") {
      const { data } = await supabase.from("hotels").insert({ ...base, visibility: "public", notes: p.descripcion ?? null }).select("id").single();
      if (!data) return null;
      index.set(key, data.id); return { kind, id: data.id };
    }
    const { data } = await supabase.from("places").insert({
      ...base, visibility: "public", category: DEFAULT_PLACE_CATEGORY, description: p.descripcion ?? null,
      horario_visita: p.horario ?? null, motivo_visita: p.motivo_visita ?? null,
    }).select("id").single();
    if (!data) return null;
    index.set(key, data.id); return { kind, id: data.id };
  };

  const dias: any[] = Array.isArray(json.dias) ? json.dias : [];
  let dayNumber = 0;
  for (const d of dias) {
    dayNumber += 1;
    const { data: day, error } = await supabase.from("city_route_days").insert({
      route_id: route.id, user_id: user.id, day_number: Number(d.dia ?? dayNumber) || dayNumber,
      title: d.titulo ?? null, notes: d.notas ?? null,
    }).select("id").single();
    if (error || !day) continue;
    const paradas: any[] = Array.isArray(d.paradas) ? d.paradas : [];
    let pos = 0;
    for (const p of paradas) {
      const target = await resolve(p);
      if (!target) continue;
      const row: any = {
        day_id: day.id, user_id: user.id, position: pos++,
        duracion_min: p.duracion_min != null ? Number(p.duracion_min) : null,
        coste_estimado: p.coste_estimado != null ? Number(p.coste_estimado) : null,
        hora_prevista: p.hora_prevista ?? null,
        comentario: p.comentario ?? p.motivo_visita ?? null,
      };
      row[`${target.kind}_id`] = target.id;
      await supabase.from("city_route_stops").insert(row);
    }
  }
  await supabase.from("city_routes").update({ num_days: Math.max(1, dias.length) }).eq("id", route.id);
}

function AIRouteDialog({
  open, onOpenChange, cityId, cityName, country, catalog, onDone,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; cityId: string; cityName: string;
  country?: string | null; catalog: CatalogItem[]; onDone: () => void;
}) {
  const { runModule } = useAIManager();
  const [days, setDays] = useState(1);
  const [onlyExisting, setOnlyExisting] = useState(true);
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sesión no válida");
      const listado = catalog.length
        ? catalog.map((c) => `- ${c.name} (${c.kind}${c.category ? `, ${c.category}` : ""})`).join("\n")
        : "(no hay elementos dados de alta)";
      const input = [
        `Ciudad: ${cityName}${country ? `, ${country}` : ""}`,
        `Número de días: ${days}`,
        onlyExisting
          ? "Restricción: usa ÚNICAMENTE los elementos ya dados de alta listados abajo. No propongas ninguno nuevo."
          : "Puedes proponer lugares, restaurantes y hoteles nuevos además de los ya dados de alta.",
        "",
        "Elementos ya dados de alta:",
        listado,
      ].join("\n");
      const res = await runModule({ module: "rutas", input, fallbackPrompt: ROUTES_PROMPT });
      if (res.status === "error") return toast.error(res.response);
      const json = extractJson(res.response);
      if (!json?.dias) return toast.error("La IA no devolvió una ruta válida");

      const { data: route, error } = await supabase.from("city_routes").insert({
        user_id: user.id, city_id: cityId,
        title: String(json.titulo ?? `Ruta IA · ${days} día(s)`).slice(0, 160),
        num_days: days, notes: json.resumen ?? null, generated_by_ai: true,
      }).select("id").single();
      if (error) throw error;
      await replaceRouteContent(route, json, catalog, cityId, !onlyExisting);
      toast.success("Ruta generada");
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al generar la ruta");
    } finally { setLoading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Ruta automática con IA</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Número de días</Label>
            <Input type="number" min={1} max={15} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyExisting} onChange={(e) => setOnlyExisting(e.target.checked)} />
            Usar solo los lugares ya dados de alta en la ciudad
          </label>
          {!onlyExisting && (
            <p className="text-xs text-muted-foreground">Los lugares nuevos propuestos se darán de alta automáticamente en la ciudad.</p>
          )}
          <Button className="w-full" onClick={generate} disabled={loading}>
            <Sparkles className="h-4 w-4" /> {loading ? "Generando…" : "Generar ruta"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
