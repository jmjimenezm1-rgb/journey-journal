import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Calendar, Wallet, MapPin, Trash2, Plane, Share2, Lock, Globe, Pencil, Star, Globe2, Wand2, FileDown, FileText, Plus, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { HeicImage } from "@/components/HeicImage";
import { ShareDialog } from "@/components/ShareDialog";
import { TripCitiesManager } from "@/components/TripCitiesManager";
import { InstagramEmbeds } from "@/components/InstagramEmbeds";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { resolveCopiedIds } from "@/lib/copied-media";
import { IconAction } from "@/components/IconAction";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RELEVANCE_VALUES, RELEVANCE_LABEL_SINGULAR } from "@/lib/relevance";
import { hasAiAccess } from "@/lib/ai-access";

export const Route = createFileRoute("/_authenticated/trips/$id")({
  head: () => ({ meta: [{ title: "Viaje · Atlas" }] }),
  component: TripDetail,
});

const STATUS_LABEL: Record<string, string> = { planned: "Planificado", ongoing: "En curso", finished: "Finalizado" };

function TripDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);

  const { data: currentUserId } = useQuery({
    queryKey: ["current-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  const { data: canUseAi = false } = useQuery({
    queryKey: ["can-use-ai"],
    queryFn: hasAiAccess,
  });

  const { data: trip, isLoading } = useQuery({
    queryKey: ["trip", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("trips").select("id,user_id,name,countries,start_date,end_date,status,description,budget,tags,cover_url,km_avion,veces_visitado,relevance,visibility,copied_from_trip_id,ciudad_origen,ciudad_destino,numero_dias,medio_transporte_principal,moneda,observaciones,numero_viajeros").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: photos } = useQuery({
    queryKey: ["trip-photos", id, (trip as any)?.copied_from_trip_id],
    enabled: Boolean(trip),
    queryFn: async () => {
      const tripIds = await resolveCopiedIds("trips", id, "copied_from_trip_id");
      const { data } = await supabase.from("photos").select("id,storage_path,url,caption,category,city_id,trip_id,site_id,site_name,site_type,created_at,taken_at,is_cover,is_favorite,visibility").in("trip_id", tripIds).order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(12);
      return data ?? [];
    },
  });

  const { data: allPhotos } = useQuery({
    queryKey: ["trip-photos-all", id],
    enabled: coverOpen,
    queryFn: async () => {
      const { data } = await supabase.from("photos").select("id,storage_path,caption,is_favorite").eq("trip_id", id).order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: budget } = useQuery({
    queryKey: ["trip-budget", id],
    queryFn: async () => {
      const { data } = await supabase.from("trip_budget_items").select("id,trip_id,amount_max,amount_min,categoria,city_id,concepto,moneda,nombre_ciudad,notas,position").eq("trip_id", id).order("position");
      return data ?? [];
    },
  });

  const { data: transports } = useQuery({
    queryKey: ["trip-transports", id],
    queryFn: async () => {
      const { data } = await supabase.from("transports").select("id,trip_id,user_id,city_origen_id,city_destino_id,compania_operadora,coste_estimado,created_at,duracion_estimada_min,enlace_reserva,estado_reserva,fecha_transporte,horario_llegada,horario_salida,identificador,localizador_reserva,lugar_llegada,lugar_salida,moneda,nombre_ciudad_destino,nombre_ciudad_origen,observaciones,orden,tipo_transporte,updated_at").eq("trip_id", id).order("orden", { ascending: true, nullsFirst: false });
      return data ?? [];
    },
  });

  const updateBudget = async (rowId: string, patch: Record<string, unknown>) => {
    const { error } = await supabase.from("trip_budget_items").update(patch as never).eq("id", rowId);
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["trip-budget", id] });
  };
  const deleteBudget = async (rowId: string) => {
    const { error } = await supabase.from("trip_budget_items").delete().eq("id", rowId);
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["trip-budget", id] });
  };
  const addBudget = async () => {
    if (!currentUserId) return;
    const { error } = await supabase.from("trip_budget_items").insert({
      trip_id: id, user_id: currentUserId, concepto: "Nuevo concepto", categoria: "other", position: (budget?.length ?? 0),
    });
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["trip-budget", id] });
  };

  const downloadDoc = async (path: string, download: string) => {
    const { data, error } = await supabase.storage.from("trip-docs").createSignedUrl(path, 300, { download });
    if (error) return toast.error(error.message);
    window.open(data.signedUrl, "_blank");
  };

  const handleDelete = async () => {
    if (!confirm("¿Eliminar este viaje?")) return;
    const { error } = await supabase.from("trips").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Viaje eliminado");
      qc.invalidateQueries({ queryKey: ["trips"] });
      navigate({ to: "/trips" });
    }
  };

  const toggleVisibility = async () => {
    if (!trip) return;
    const next = trip.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("trips").update({ visibility: next }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success(next === "public" ? "Ahora es público" : "Ahora es privado");
      qc.invalidateQueries({ queryKey: ["trip", id] });
      qc.invalidateQueries({ queryKey: ["trips"] });
    }
  };

  const handleEdit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: String(fd.get("name") || "").slice(0, 120),
      countries: String(fd.get("countries") || "").split(",").map((s) => s.trim()).filter(Boolean),
      start_date: (fd.get("start_date") as string) || null,
      end_date: (fd.get("end_date") as string) || null,
      description: String(fd.get("description") || "").slice(0, 2000),
      budget: fd.get("budget") ? Number(fd.get("budget")) : null,
      status: ((fd.get("status") as string) || "planned") as "planned" | "ongoing" | "finished",
      visibility: ((fd.get("visibility") as string) || "private") as "private" | "public",
      tags: String(fd.get("tags") || "").split(",").map((s) => s.trim()).filter(Boolean),
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      veces_visitado: fd.get("veces_visitado") !== null && String(fd.get("veces_visitado")) !== "" ? Number(fd.get("veces_visitado")) : null,
      km_avion: fd.get("km_avion") !== null && String(fd.get("km_avion")) !== "" ? Number(fd.get("km_avion")) : null,
    } as any;
    const { error } = await supabase.from("trips").update(payload).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Viaje actualizado");
      if (payload.status === "finished" && trip?.status !== "finished") {
        const { applyFinishedTripKm } = await import("@/lib/trip-km");
        const totals = await applyFinishedTripKm(id);
        const sum = Object.values(totals).reduce((s, n) => s + n, 0);
        if (sum) toast.success(`Se han sumado ${Math.round(sum).toLocaleString()} km a tu perfil`);
      }
      qc.invalidateQueries({ queryKey: ["trip", id] });
      qc.invalidateQueries({ queryKey: ["trips"] });
      setEditOpen(false);
    }
  };

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!trip) return <p>No encontrado. <Link to="/trips" className="text-primary">Volver</Link></p>;
  const canEdit = currentUserId === trip.user_id;
  const favorite = (photos ?? []).find((p: any) => p.is_favorite) ?? null;
  const visibleCountries = (trip.countries ?? []).map((country) => String(country).trim()).filter(Boolean);
  const visibleTags = (trip.tags ?? []).map((tag) => String(tag).trim()).filter(Boolean);
  const visibleDates = [trip.start_date, trip.end_date].filter(Boolean).map((date) => new Date(date as string).toLocaleDateString());
  const visitedCount = Number((trip as any).veces_visitado ?? 0);
  const airplaneKm = Number((trip as any).km_avion ?? 0);
  const visibleSummaryCount = [
    visibleDates.length > 0,
    visitedCount > 1 || airplaneKm > 0,
    Number(trip.budget) > 0,
    visibleTags.length > 0,
  ].filter(Boolean).length;
  const actionColumnClass = visibleSummaryCount === 0
    ? "md:col-span-4"
    : visibleSummaryCount === 1
      ? "md:col-span-3"
      : visibleSummaryCount === 2
        ? "md:col-span-2"
        : "md:col-span-1";

  const actionSize = "h-8 w-full justify-center px-1 sm:h-9 sm:px-2.5";
  const headerActions = (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-1 md:gap-1.5">
      {canUseAi && <Link to="/trip-generator" search={{ tripId: id } as any}>
        <IconAction icon={Wand2} label={(trip as any).propuesta_ia_texto ? "Ver en Generador IA" : "Planificar con IA"} labelFrom="never" className={actionSize} />
      </Link>}
      {(trip as any).pdf_storage_path && (
        <IconAction icon={FileDown} label="Descargar PDF" labelFrom="never" onClick={() => downloadDoc((trip as any).pdf_storage_path, `${trip.name}.pdf`)} className={actionSize} />
      )}
      {(trip as any).word_storage_path && (
        <IconAction icon={FileText} label="Descargar Word" labelFrom="never" onClick={() => downloadDoc((trip as any).word_storage_path, `${trip.name}.doc`)} className={actionSize} />
      )}
      <Link to="/map" search={{ trip: id } as any}>
        <IconAction icon={Globe2} label="Ver en mapa" labelFrom="never" className={actionSize} />
      </Link>
      {canEdit && (
        <IconAction icon={Pencil} label="Editar" labelFrom="never" onClick={() => setEditOpen(true)} className={actionSize} />
      )}
      {canEdit && (
        <IconAction icon={ImageIcon} label="Elegir foto de portada" labelFrom="never" onClick={() => setCoverOpen(true)} className={actionSize} />
      )}
      <IconAction
        icon={trip.visibility === "public" ? Globe : Lock}
        label={trip.visibility === "public" ? "Público" : "Privado"}
        labelFrom="never"
        onClick={toggleVisibility}
        className={actionSize}
      />
      <IconAction icon={Share2} label="Compartir acceso" labelFrom="never" onClick={() => setShareOpen(true)} className={actionSize} />
      <IconAction icon={Trash2} label="Eliminar viaje" labelFrom="never" onClick={handleDelete} variant="danger" className={actionSize} />
    </div>
  );

  const toggleFavorite = async (photo: any) => {
    if (!canEdit) return;
    if (photo.is_favorite) {
      const { error } = await supabase.from("photos").update({ is_favorite: false }).eq("id", photo.id);
      if (error) return toast.error(error.message);
      toast.success("Quitada como portada");
    } else {
      const { error: e1 } = await supabase.from("photos").update({ is_favorite: false }).eq("trip_id", id).eq("is_favorite", true);
      if (e1) return toast.error(e1.message);
      const { error: e2 } = await supabase.from("photos").update({ is_favorite: true }).eq("id", photo.id);
      if (e2) return toast.error(e2.message);
      toast.success("Marcada como portada del viaje");
    }
    qc.invalidateQueries({ queryKey: ["trip-photos", id] });
    qc.invalidateQueries({ queryKey: ["trip-photos-all", id] });
    qc.invalidateQueries({ queryKey: ["trip-covers"] });
  };

  const chooseCover = async (photo: any) => {
    await supabase.from("photos").update({ is_favorite: false }).eq("trip_id", id).eq("is_favorite", true);
    const { error } = await supabase.from("photos").update({ is_favorite: true }).eq("id", photo.id);
    if (error) return toast.error(error.message);
    toast.success("Portada actualizada");
    qc.invalidateQueries({ queryKey: ["trip-photos", id] });
    qc.invalidateQueries({ queryKey: ["trip-photos-all", id] });
    qc.invalidateQueries({ queryKey: ["trip-covers"] });
    setCoverOpen(false);
  };

  return (
    <div className="space-y-8">
      <Link to="/trips" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Volver a viajes
      </Link>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
        <div className="relative aspect-[21/9] bg-gradient-to-br from-secondary to-clay">
          {favorite ? (
            <HeicImage storagePath={favorite.storage_path} alt={trip.name} className="h-full w-full object-cover" />
          ) : trip.cover_url ? (
            <img src={trip.cover_url} alt={trip.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-primary"><Plane className="h-16 w-16" /></div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
          <div className="absolute bottom-0 left-0 p-8">
            <span className="rounded-full bg-cream/90 px-3 py-1 text-xs font-medium text-ink">{STATUS_LABEL[trip.status]}</span>
            <h1 className="mt-3 max-w-full break-words font-display text-xl font-bold leading-tight text-cream sm:text-2xl md:text-3xl">{trip.name}</h1>
            {visibleCountries.length > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-cream/90"><MapPin className="h-4 w-4" />{visibleCountries.join(" · ")}</p>
            )}
          </div>
        </div>
        <div className="grid gap-6 p-8 md:grid-cols-4">
          {visibleDates.length > 0 && <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Fechas</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium"><Calendar className="h-4 w-4" />{visibleDates.join(" → ")}</p>
          </div>}
          {(visitedCount > 1 || airplaneKm > 0) && <div>
            {visitedCount > 1 && <><p className="text-xs uppercase tracking-wider text-muted-foreground">País</p><p className="mt-1 text-sm">Visitado {visitedCount} veces</p></>}
            {airplaneKm > 0 && <><p className={visitedCount > 1 ? "mt-3 text-xs uppercase tracking-wider text-muted-foreground" : "text-xs uppercase tracking-wider text-muted-foreground"}>Km en avión</p><p className="mt-1 text-sm">{airplaneKm.toLocaleString()} km</p></>}
          </div>}
          {Number(trip.budget) > 0 && <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Presupuesto</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium"><Wallet className="h-4 w-4" />{trip.budget} €</p>
          </div>}
          {visibleTags.length > 0 && <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Etiquetas</p>
            <p className="mt-1 font-medium">{visibleTags.join(", ")}</p>
          </div>}
          <div className={actionColumnClass}>
            <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">Acciones</p>
            {headerActions}
          </div>
        </div>
        {trip.description && (
          <div className="border-t border-border px-8 py-6">
            <p className="leading-relaxed text-foreground/90">{trip.description}</p>
          </div>
        )}
      </div>

      <TripCitiesManager tripId={id} canEdit={canEdit} />

      {/* Transportes */}
      {transports && transports.length > 0 && (
        <section>
          <h2 className="mb-4 flex items-center gap-2 font-display text-2xl font-semibold"><Plane className="h-5 w-5 text-primary" /> Transportes</h2>
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Origen → Destino</th>
                  <th className="px-3 py-2 text-left">Tipo</th>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Compañía</th>
                  <th className="px-3 py-2 text-left">Horario</th>
                  <th className="px-3 py-2 text-right">Coste</th>
                  <th className="px-3 py-2 text-left">Estado</th>
                </tr>
              </thead>
              <tbody>
                {transports.map((t: any) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="px-3 py-2">{t.nombre_ciudad_origen} → {t.nombre_ciudad_destino}</td>
                    <td className="px-3 py-2">{t.tipo_transporte}</td>
                    <td className="px-3 py-2">{t.fecha_transporte ?? "—"}</td>
                    <td className="px-3 py-2">{t.compania_operadora ?? "—"}</td>
                    <td className="px-3 py-2">{[t.horario_salida, t.horario_llegada].filter(Boolean).join(" → ") || "—"}</td>
                    <td className="px-3 py-2 text-right">{t.coste_estimado != null ? `${t.coste_estimado} ${t.moneda ?? ""}` : "—"}</td>
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <select
                          value={t.estado_reserva}
                          onChange={async (e) => {
                            await supabase.from("transports").update({ estado_reserva: e.target.value as any }).eq("id", t.id);
                            qc.invalidateQueries({ queryKey: ["trip-transports", id] });
                          }}
                          className="h-7 rounded border border-input bg-background px-1 text-xs"
                        >
                          <option value="pending">Pendiente</option>
                          <option value="not_needed">No requiere</option>
                          <option value="booked">Reservado</option>
                          <option value="cancelled">Cancelado</option>
                        </select>
                      ) : t.estado_reserva}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Presupuesto detallado */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold"><Wallet className="h-5 w-5 text-primary" /> Presupuesto detallado</h2>
          {canEdit && (
            <Button size="sm" variant="outline" onClick={addBudget}><Plus className="h-3.5 w-3.5" /> Añadir línea</Button>
          )}
        </div>
        {budget && budget.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-secondary/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Concepto</th>
                  <th className="px-3 py-2 text-left">Ciudad</th>
                  <th className="px-3 py-2 text-left">Categoría</th>
                  <th className="px-3 py-2 text-right w-24">Min</th>
                  <th className="px-3 py-2 text-right w-24">Max</th>
                  <th className="px-3 py-2 text-left">Notas</th>
                  {canEdit && <th />}
                </tr>
              </thead>
              <tbody>
                {budget.map((b: any) => (
                  <tr key={b.id} className="border-b last:border-0">
                    <td className="px-2 py-1"><input disabled={!canEdit} defaultValue={b.concepto ?? ""} onBlur={(e) => updateBudget(b.id, { concepto: e.target.value })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" /></td>
                    <td className="px-2 py-1"><input disabled={!canEdit} defaultValue={b.nombre_ciudad ?? ""} onBlur={(e) => updateBudget(b.id, { nombre_ciudad: e.target.value })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" /></td>
                    <td className="px-2 py-1"><input disabled={!canEdit} defaultValue={b.categoria ?? ""} onBlur={(e) => updateBudget(b.id, { categoria: e.target.value })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" /></td>
                    <td className="px-2 py-1"><input disabled={!canEdit} type="number" defaultValue={b.amount_min ?? ""} onBlur={(e) => updateBudget(b.id, { amount_min: e.target.value === "" ? null : Number(e.target.value) })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 text-right focus:border-input focus:bg-background" /></td>
                    <td className="px-2 py-1"><input disabled={!canEdit} type="number" defaultValue={b.amount_max ?? ""} onBlur={(e) => updateBudget(b.id, { amount_max: e.target.value === "" ? null : Number(e.target.value) })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 text-right focus:border-input focus:bg-background" /></td>
                    <td className="px-2 py-1"><input disabled={!canEdit} defaultValue={b.notas ?? ""} onBlur={(e) => updateBudget(b.id, { notas: e.target.value })} className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" /></td>
                    {canEdit && <td className="px-2 py-1 text-right"><Button size="icon" variant="ghost" onClick={() => deleteBudget(b.id)}><Trash2 className="h-3.5 w-3.5" /></Button></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-secondary/30 text-xs font-semibold">
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-right">Total (max estimado)</td>
                  <td />
                  <td className="px-3 py-2 text-right">{budget.reduce((a: number, b: any) => a + (Number(b.amount_max) || Number(b.amount_min) || 0), 0).toLocaleString()} {trip.moneda ?? "EUR"}</td>
                  <td colSpan={canEdit ? 2 : 1} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Sin presupuesto detallado.</p>
        )}
      </section>

      <InstagramEmbeds tripId={id} sourceTripId={(trip as any)?.copied_from_trip_id} canEdit={canEdit} />

      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">Fotografías del viaje</h2>
          <Link to="/gallery" search={{ trip: id, city: undefined, site: undefined, upload: true } as any} className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-2 text-sm text-primary transition hover:bg-muted">
            <ImageIcon className="h-4 w-4" /> Añadir fotos
          </Link>
        </div>
        {(() => {
          const gridPhotos = (photos ?? []).filter((p: any) => !p.is_favorite);
          return gridPhotos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            {gridPhotos.map((p: any) => (
              <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg bg-secondary">
                <button type="button" onClick={() => setSelectedPhotoId(p.id)} className="h-full w-full focus:outline-none focus:ring-2 focus:ring-ring" aria-label="Ampliar fotografía">
                  <HeicImage storagePath={p.storage_path} alt={p.caption ?? ""} className="h-full w-full object-cover" />
                </button>
                {canEdit && p.trip_id === id && (
                  <button
                    type="button"
                    onClick={() => toggleFavorite(p)}
                    aria-label={p.is_favorite ? "Quitar como portada" : "Marcar como portada"}
                    title={p.is_favorite ? "Portada del viaje" : "Marcar como portada"}
                    className="absolute right-2 top-2 rounded-full bg-background/80 p-1.5 shadow-soft backdrop-blur transition hover:bg-background"
                  >
                    <Star className={`h-4 w-4 ${p.is_favorite ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground"}`} />
                  </button>
                )}
                {p.is_favorite && (
                  <span className="absolute bottom-2 left-2 rounded-full bg-background/80 px-2 py-0.5 text-[10px] font-medium backdrop-blur">Portada</span>
                )}
              </div>
            ))}
          </div>
          ) : (
          <p className="text-sm text-muted-foreground">Aún no hay fotografías. <Link to="/gallery" search={{ trip: id, city: undefined, site: undefined, upload: true } as any} className="text-primary hover:underline">Sube algunas →</Link></p>
          );
        })()}
      </section>

      <MediaViewerDialog
        items={(photos ?? []).filter((p: any) => !p.is_favorite).map((p: any) => ({ id: p.id, kind: "photo" as const, storage_path: p.storage_path, caption: p.caption }))}
        selectedId={selectedPhotoId}
        open={Boolean(selectedPhotoId)}
        onOpenChange={(open) => { if (!open) setSelectedPhotoId(null); }}
      />

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        resourceType="trip"
        resourceId={id}
        ownerUserId={trip.user_id}
      />
      <Dialog open={coverOpen} onOpenChange={setCoverOpen}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle className="font-display text-2xl">Elegir foto de portada</DialogTitle></DialogHeader>
          {allPhotos && allPhotos.length > 0 ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {allPhotos.map((p: any) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => chooseCover(p)}
                  className={`group relative aspect-square overflow-hidden rounded-lg border-2 bg-secondary transition ${p.is_favorite ? "border-primary" : "border-transparent hover:border-primary/50"}`}
                >
                  <HeicImage storagePath={p.storage_path} alt={p.caption ?? ""} className="h-full w-full object-cover" />
                  {p.is_favorite && <span className="absolute bottom-1 left-1 rounded bg-background/85 px-1.5 py-0.5 text-[10px] font-medium backdrop-blur">Portada</span>}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Este viaje aún no tiene fotografías en la galería.</p>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
       <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
         <DialogHeader><DialogTitle className="font-display text-2xl">Editar viaje</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div><Label htmlFor="e-name">Nombre</Label><Input id="e-name" name="name" required maxLength={120} defaultValue={trip.name} /></div>
            <div><Label htmlFor="e-countries">Países (separados por coma)</Label><Input id="e-countries" name="countries" maxLength={200} defaultValue={trip.countries?.join(", ") ?? ""} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="e-start">Inicio</Label><Input id="e-start" name="start_date" type="date" defaultValue={trip.start_date ?? ""} /></div>
              <div><Label htmlFor="e-end">Fin</Label><Input id="e-end" name="end_date" type="date" defaultValue={trip.end_date ?? ""} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="e-veces">Veces visitado el país</Label><Input id="e-veces" name="veces_visitado" type="number" min="0" step="1" defaultValue={(trip as any).veces_visitado ?? ""} /></div>
              <div><Label htmlFor="e-km">Km en avión en el país</Label><Input id="e-km" name="km_avion" type="number" min="0" step="1" defaultValue={(trip as any).km_avion ?? ""} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="e-budget">Presupuesto (€)</Label><Input id="e-budget" name="budget" type="number" min="0" step="0.01" defaultValue={trip.budget ?? ""} /></div>
              <div>
                <Label htmlFor="e-status">Estado</Label>
                <Select name="status" defaultValue={trip.status}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="planned">Planificado</SelectItem>
                    <SelectItem value="ongoing">En curso</SelectItem>
                    <SelectItem value="finished">Finalizado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="e-visibility">Visibilidad</Label>
              <Select name="visibility" defaultValue={trip.visibility}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Privado</SelectItem>
                  <SelectItem value="public">Público</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="e-relevance">Categoría</Label>
              <Select name="relevance" defaultValue={(trip as any).relevance ?? "otros"}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RELEVANCE_VALUES.map((v) => (
                    <SelectItem key={v} value={v}>{RELEVANCE_LABEL_SINGULAR[v]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label htmlFor="e-tags">Etiquetas (separadas por coma)</Label><Input id="e-tags" name="tags" maxLength={200} defaultValue={trip.tags?.join(", ") ?? ""} /></div>
            <div><Label htmlFor="e-description">Descripción</Label><Textarea id="e-description" name="description" rows={3} maxLength={2000} defaultValue={trip.description ?? ""} /></div>
            <Button type="submit" className="w-full">Guardar cambios</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
