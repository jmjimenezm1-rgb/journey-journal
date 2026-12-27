import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Sparkles, Loader2, Plus, Trash2, FileDown, FileText, Save, Wand2, MapPin, ExternalLink, Cloud, Landmark, UtensilsCrossed, BedDouble, Bus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { AIManagerProvider, useAIManager } from "@/lib/ai-manager/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { hasAiAccess } from "@/lib/ai-access";
import { normalizeRestaurantCategory } from "@/lib/restaurant-categories";
import { parseProposal, exportProposalPDF, exportProposalWord, bookingSearchUrl, transportSearchUrl, proposalPDFBlob, proposalWordBlob, proposalSlug, type TripProposal } from "@/lib/trip-export";

export const Route = createFileRoute("/_authenticated/trip-generator")({
  head: () => ({
    meta: [
      { title: "Generador inteligente de rutas · Atlas" },
      { name: "description", content: "Diseña tu próximo viaje con IA: ciudades, alojamientos, transportes y presupuesto en minutos." },
    ],
  }),
  beforeLoad: async () => {
    if (!(await hasAiAccess())) throw redirect({ to: "/dashboard" });
  },
  validateSearch: (s: Record<string, unknown>): { tripId?: string } => ({ tripId: typeof s.tripId === "string" ? s.tripId : undefined }),
  component: () => (
    <AIManagerProvider>
      <TripGeneratorPage />
    </AIManagerProvider>
  ),
});

type Alojamiento = "hotel" | "apartment" | "own" | "friends_family" | "undefined";
type CityFilter = { nombre: string; alojamiento: Alojamiento; pivote: boolean; noches?: string };
type Filtros = {
  nombre: string;
  zona: string;
  ciudadOrigen: string;
  ciudadDestino: string;
  origenIgualDestino: boolean;
  ciudades: CityFilter[];
  fechaInicio: string;
  fechaFin: string;
  duracion: string;
  transporte: "public" | "own" | "";
  presupuesto: string;
  moneda: string;
  viajeros: string;
  usarRutas: boolean;
  restringirCiudades: boolean;
};

const ALOJ_LABEL: Record<Alojamiento, string> = {
  hotel: "Hotel",
  apartment: "Apartamento",
  own: "Alojamiento propio",
  friends_family: "Casa amigos/familia",
  undefined: "Sin definir",
};

function TripGeneratorPage() {
  const { runModule } = useAIManager();
  const navigate = useNavigate();
  const search = Route.useSearch();

  const [f, setF] = useState<Filtros>({
    nombre: "",
    zona: "",
    ciudadOrigen: "",
    ciudadDestino: "",
    origenIgualDestino: false,
    ciudades: [],
    fechaInicio: "",
    fechaFin: "",
    duracion: "",
    transporte: "",
    presupuesto: "",
    moneda: "EUR",
    viajeros: "2",
    usarRutas: true,
    restringirCiudades: true,
  });
  const [loading, setLoading] = useState(false);
  const [proposal, setProposal] = useState<TripProposal | null>(null);
  const [saving, setSaving] = useState(false);
  const [materializing, setMaterializing] = useState(false);
  const [savedTripId, setSavedTripId] = useState<string | null>(null);
  const [placesCityFilter, setPlacesCityFilter] = useState<string>("");
  const [restCityFilter, setRestCityFilter] = useState<string>("");
  const [uploadingDocs, setUploadingDocs] = useState(false);

  // Load an existing trip proposal for review (?tripId=...)
  useEffect(() => {
    (async () => {
      const tid = search.tripId;
      if (!tid) return;
      const { data } = await supabase.from("trips").select("*").eq("id", tid).maybeSingle();
      if (!data) return;
      setSavedTripId(tid);
      if (data.propuesta_ia_texto || data.propuesta_ia_json) {
        setProposal({ narrativa: String(data.propuesta_ia_texto ?? ""), json: (data.propuesta_ia_json as TripProposal["json"]) ?? {} });
      }
      // Load the trip's own cities so a manually created trip can be planned with AI
      const { data: tc } = await supabase
        .from("trip_cities")
        .select("position, noches_pernocta, tipo_alojamiento, es_pivote, cities(name)")
        .eq("trip_id", tid)
        .order("position", { ascending: true });
      const loadedCities: CityFilter[] = ((tc ?? []) as any[])
        .map((r) => ({
          nombre: r.cities?.name ?? "",
          alojamiento: (r.tipo_alojamiento ?? "undefined") as Alojamiento,
          pivote: Boolean(r.es_pivote),
          noches: r.noches_pernocta != null ? String(r.noches_pernocta) : undefined,
        }))
        .filter((c) => c.nombre);
      setF((v) => ({
        ...v,
        ciudades: v.ciudades.length ? v.ciudades : loadedCities,
        nombre: data.name ?? v.nombre,
        zona: (data.zona_geografica as string) ?? v.zona,
        ciudadOrigen: (data.ciudad_origen as string) ?? v.ciudadOrigen,
        ciudadDestino: (data.ciudad_destino as string) ?? v.ciudadDestino,
        origenIgualDestino: Boolean(data.origen_igual_destino) || v.origenIgualDestino,
        duracion: data.numero_dias ? String(data.numero_dias) : v.duracion,
        presupuesto: data.presupuesto_usuario ? String(data.presupuesto_usuario) : v.presupuesto,
        moneda: data.moneda ?? v.moneda,
        viajeros: data.numero_viajeros ? String(data.numero_viajeros) : v.viajeros,
        transporte: (data.medio_transporte_principal as Filtros["transporte"]) ?? v.transporte,
        fechaInicio: (data.start_date as string) ?? v.fechaInicio,
        fechaFin: (data.end_date as string) ?? v.fechaFin,
      }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.tripId]);

  const addCity = () => setF((v) => ({ ...v, ciudades: [...v.ciudades, { nombre: "", alojamiento: "undefined", pivote: false }] }));
  const removeCity = (i: number) => setF((v) => ({ ...v, ciudades: v.ciudades.filter((_, idx) => idx !== i) }));
  const updateCity = (i: number, patch: Partial<CityFilter>) =>
    setF((v) => ({ ...v, ciudades: v.ciudades.map((c, idx) => (idx === i ? { ...c, ...patch, ...(patch.alojamiento === "own" ? { pivote: true } : {}) } : c)) }));

  const buildInput = (extra?: { rutas?: string; soloNuevo?: string[] }) => {
    const ciudadesTxt = f.ciudades.length
      ? f.ciudades
          .map((c) => `- ${c.nombre} (alojamiento: ${ALOJ_LABEL[c.alojamiento]}${c.pivote ? ", PIVOTE" : ""}${c.noches ? `, noches pernocta: ${c.noches}` : ""})`)
          .join("\n")
      : "(sin ciudades específicas — propón tú)";
    return `Zona geográfica: ${f.zona || "(libre)"}
Ciudad de origen: ${f.ciudadOrigen || "(no informada)"}
Ciudad de destino final: ${f.origenIgualDestino ? `${f.ciudadOrigen || "(igual que origen)"} (origen = destino)` : (f.ciudadDestino || "(no informada)")}
Ciudades del usuario:
${ciudadesTxt}
Fechas: ${f.fechaInicio || "?"} → ${f.fechaFin || "?"}
Duración indicada (días): ${f.duracion || "(no informada, propón óptima)"}
Transporte principal: ${f.transporte === "public" ? "Público" : f.transporte === "own" ? "Propio" : "(no informado)"}
Presupuesto: ${f.presupuesto || "(no informado, estíma)"} ${f.moneda}
Viajeros: ${f.viajeros}
Moneda: ${f.moneda}
${f.restringirCiudades
  ? "Restricción de ciudades: usa EXCLUSIVAMENTE las ciudades indicadas por el usuario. No añadas ninguna ciudad nueva."
  : "Restricción de ciudades: puedes proponer ciudades adicionales además de las indicadas si mejoran el itinerario."}
${extra?.rutas ? `\nRutas ya creadas por el usuario en estas ciudades (RESPÉTALAS e intégralas en la planificación de los días):\n${extra.rutas}` : ""}
${extra?.soloNuevo?.length ? `\nREGENERACIÓN PARCIAL: las siguientes ciudades ya están planificadas y NO deben modificarse: ${extra.soloNuevo.join(", ")}. Genera contenido nuevo (lugares, restaurantes, alojamiento y transportes) SOLO para el resto de ciudades y recalcula el presupuesto total incluyendo todo.` : ""}

RESPONDE OBLIGATORIAMENTE en dos bloques: ===NARRATIVA=== y ===JSON=== como se te indicó.`;
  };

  const collectRoutesContext = async (): Promise<string> => {
    if (!f.usarRutas || !f.ciudades.length) return "";
    const names = f.ciudades.map((c) => c.nombre.trim()).filter(Boolean);
    if (!names.length) return "";
    const { data: cities } = await supabase.from("cities").select("id, name").in("name", names);
    if (!cities?.length) return "";
    const { data: routes } = await supabase
      .from("city_routes")
      .select("id, city_id, title, num_days, notes")
      .in("city_id", cities.map((c) => c.id));
    if (!routes?.length) return "";
    const byCity = new Map(cities.map((c) => [c.id, c.name]));
    return routes
      .map((r) => `- ${byCity.get(r.city_id) ?? ""}: "${r.title}" (${r.num_days} día/s)${r.notes ? ` — ${r.notes}` : ""}`)
      .join("\n");
  };

  const generate = async (opts?: { soloNuevo?: boolean }) => {
    if (!f.ciudades.length && !f.zona.trim() && !f.ciudadOrigen.trim()) {
      toast.error("Indica al menos una zona geográfica, una ciudad o ciudad de origen.");
      return;
    }
    setLoading(true);
    setProposal(null);
    try {
      const rutas = await collectRoutesContext();
      const yaPlanificadas = opts?.soloNuevo
        ? ((proposal?.json.ciudades ?? []) as Array<Record<string, unknown>>)
            .map((c) => String(c.nombre ?? "")).filter(Boolean)
        : [];
      const res = await runModule({ module: "viajes", input: buildInput({ rutas, soloNuevo: yaPlanificadas }) });
      if (res.status === "error") {
        toast.error(res.response);
        return;
      }
      const parsed = parseProposal(res.response);
      setProposal(parsed);
      toast.success("Propuesta generada");
    } finally {
      setLoading(false);
    }
  };

  const saveDraft = async () => {
    if (!proposal) return;
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sesión no válida");
      const v = proposal.json.viaje ?? {};
      const presupEst = Number((proposal.json.presupuesto as { total_estimado?: number } | undefined)?.total_estimado ?? v.presupuesto_estimado ?? 0) || null;
      const presupUsr = f.presupuesto ? Number(f.presupuesto) : null;
      const payload = {
        user_id: user.id,
        name: f.nombre || String((v as { nombre?: string }).nombre ?? "Viaje generado por IA"),
        description: String((v as { descripcion?: string }).descripcion ?? "").slice(0, 800) || null,
        zona_geografica: f.zona || String((v as { zona_geografica?: string }).zona_geografica ?? "") || null,
        ciudad_origen: f.ciudadOrigen || String((v as { ciudad_origen?: string }).ciudad_origen ?? "") || null,
        ciudad_destino: (f.origenIgualDestino ? f.ciudadOrigen : f.ciudadDestino) || String((v as { ciudad_destino?: string }).ciudad_destino ?? "") || null,
        origen_igual_destino: f.origenIgualDestino || Boolean((v as { origen_igual_destino?: boolean }).origen_igual_destino),
        numero_dias: f.duracion ? Number(f.duracion) : Number((v as { numero_dias?: number }).numero_dias ?? 0) || null,
        numero_viajeros: Number(f.viajeros) || null,
        presupuesto_usuario: presupUsr,
        presupuesto_estimado: presupEst,
        diferencia_presupuesto: presupUsr && presupEst ? presupUsr - presupEst : null,
        moneda: f.moneda,
        medio_transporte_principal: (f.transporte || null) as "public" | "own" | null,
        estado: "draft",
        propuesta_ia_texto: proposal.narrativa,
        propuesta_ia_json: proposal.json as never,
        fecha_generacion: new Date().toISOString(),
        start_date: f.fechaInicio || null,
        end_date: f.fechaFin || null,
      };
      if (savedTripId) {
        const { error } = await supabase.from("trips").update(payload as never).eq("id", savedTripId);
        if (error) throw error;
        toast.success("Propuesta actualizada");
      } else {
        const { data, error } = await supabase.from("trips").insert(payload as never).select("id").single();
        if (error) throw error;
        setSavedTripId(data.id);
        toast.success("Propuesta guardada como borrador");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const uploadDoc = async (tripId: string, kind: "pdf" | "word") => {
    if (!proposal) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const slug = proposalSlug(displayName);
    const path = `${user.id}/${tripId}/${slug}.${kind === "pdf" ? "pdf" : "doc"}`;
    const blob = kind === "pdf" ? proposalPDFBlob(proposal, displayName) : proposalWordBlob(proposal, displayName);
    const { error } = await supabase.storage.from("trip-docs").upload(path, blob, {
      upsert: true,
      contentType: kind === "pdf" ? "application/pdf" : "application/msword",
    });
    if (error) throw error;
    return path;
  };

  const materialize = async () => {
    if (!proposal) return;
    setMaterializing(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Sesión no válida");
      let tripId = savedTripId;
      if (!tripId) {
        await saveDraft();
        // saveDraft sets state async, refetch newest
        const { data: fresh } = await supabase.from("trips").select("id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
        tripId = fresh?.id ?? null;
      }
      if (!tripId) throw new Error("No se pudo crear el viaje base");

      // Wipe existing structured content for this trip before rewriting.
      await Promise.all([
        supabase.from("trip_cities").delete().eq("trip_id", tripId),
        supabase.from("places").delete().eq("trip_id", tripId),
        supabase.from("restaurants").delete().eq("trip_id", tripId),
        supabase.from("hotels").delete().eq("trip_id", tripId),
        supabase.from("transports").delete().eq("trip_id", tripId),
        supabase.from("trip_budget_items").delete().eq("trip_id", tripId),
      ]);

      const cityIdByName = new Map<string, string>();

      // Ciudades
      const jc = proposal.json.ciudades ?? [];
      for (let i = 0; i < jc.length; i++) {
        const c = jc[i] as Record<string, unknown>;
        const nombre = String(c.nombre ?? "").trim();
        if (!nombre) continue;
        const { data: existing } = await supabase
          .from("cities")
          .select("id")
          .eq("user_id", user.id)
          .eq("name", nombre)
          .maybeSingle();
        let cityId = existing?.id;
        if (!cityId) {
          const ins = await supabase
            .from("cities")
            .insert({
              user_id: user.id,
              name: nombre,
              country: String(c.pais ?? "Sin especificar"),
              lat: c.lat ? Number(c.lat) : null,
              lng: c.lng ? Number(c.lng) : null,
              climate: String(c.clima ?? "") || null,
              currency: String(c.moneda ?? f.moneda) || null,
            })
            .select("id")
            .single();
          if (ins.error) throw ins.error;
          cityId = ins.data.id;
        }
        cityIdByName.set(nombre.toLowerCase(), cityId!);

        await supabase.from("trip_cities").insert({
          trip_id: tripId,
          city_id: cityId,
          // The proposal array already contains the requested order.
          // Keep positions zero-based and unique for manual reordering.
          position: i,
          dias_estancia: c.dias ? Number(c.dias) : null,
          noches_pernocta: c.noches_pernocta ? Number(c.noches_pernocta) : (c.dias ? Number(c.dias) : null),
          fecha_llegada: (c.fecha_llegada as string) || null,
          fecha_salida: (c.fecha_salida as string) || null,
          es_pivote: Boolean(c.es_pivote),
          tipo_alojamiento: (c.tipo_alojamiento as Alojamiento) || "undefined",
          tiene_alojamiento_propio: Boolean(c.tiene_alojamiento_propio || c.es_pivote),
          coste_estimado: c.coste_estimado ? Number(c.coste_estimado) : null,
          clima_esperado: String(c.clima ?? "") || null,
          moneda: String(c.moneda ?? f.moneda) || null,
          es_solicitada_usuario: f.ciudades.some((x) => x.nombre.toLowerCase() === nombre.toLowerCase()),
          es_sugerida_ia: !f.ciudades.some((x) => x.nombre.toLowerCase() === nombre.toLowerCase()),
        });
      }

      // Lugares
      for (const l of proposal.json.lugares_interes ?? []) {
        const lp = l as Record<string, unknown>;
        const cityId = cityIdByName.get(String(lp.ciudad ?? "").toLowerCase()) ?? null;
        await supabase.from("places").insert({
          user_id: user.id,
          visibility: "public",
          trip_id: tripId,
          city_id: cityId,
          name: String(lp.nombre ?? "Lugar"),
          description: String(lp.descripcion ?? "") || null,
          lat: lp.lat ? Number(lp.lat) : null,
          lng: lp.lng ? Number(lp.lng) : null,
          prioridad: lp.prioridad ? Number(lp.prioridad) : null,
          dia_recomendado: lp.dia ? Number(lp.dia) : null,
          duracion_estimada_min: lp.duracion_min ? Number(lp.duracion_min) : null,
          coste_estimado: lp.coste ? Number(lp.coste) : null,
          categoria: String(lp.categoria ?? "") || null,
          motivo_visita: String(lp.motivo_visita ?? "") || null,
          horario_visita: String(lp.horario_visita ?? "") || null,
          google_maps_url: String(lp.google_maps_url ?? "") || mapsUrl(lp),
        });
      }

      // Restaurantes
      for (const r of proposal.json.restaurantes ?? []) {
        const rp = r as Record<string, unknown>;
        const cityId = cityIdByName.get(String(rp.ciudad ?? "").toLowerCase()) ?? null;
        await supabase.from("restaurants").insert({
          user_id: user.id,
          visibility: "public",
          trip_id: tripId,
          city_id: cityId,
          name: String(rp.nombre ?? "Restaurante"),
          cuisine: normalizeRestaurantCategory(String(rp.cocina ?? "")),
          address: String(rp.direccion ?? "") || null,
          description: String(rp.descripcion ?? "") || null,
          motivo_visita: String(rp.motivo_visita ?? "") || null,
          horario: String(rp.horario ?? "") || null,
          price_level: String(rp.precio ?? "") || null,
          coste_estimado: rp.coste_estimado ? Number(rp.coste_estimado) : null,
          lat: rp.lat ? Number(rp.lat) : null,
          lng: rp.lng ? Number(rp.lng) : null,
          google_maps_url: String(rp.google_maps_url ?? "") || mapsUrl(rp),
          website: String(rp.web ?? "") || null,
        });
      }

      // Hoteles
      for (const h of proposal.json.hoteles ?? []) {
        const hp = h as Record<string, unknown>;
        const cityKey = String(hp.ciudad ?? "").toLowerCase();
        const cityId = cityIdByName.get(cityKey) ?? null;
        // Skip si ciudad pivote con alojamiento propio
        const cityJson = (proposal.json.ciudades ?? []).find((c) => String((c as Record<string, unknown>).nombre ?? "").toLowerCase() === cityKey) as Record<string, unknown> | undefined;
        if (cityJson && (cityJson.es_pivote || cityJson.tiene_alojamiento_propio)) continue;
        await supabase.from("hotels").insert({
          user_id: user.id,
          visibility: "public",
          trip_id: tripId,
          city_id: cityId,
          name: String(hp.nombre ?? "Alojamiento"),
          zona_recomendada: String(hp.zona ?? "") || null,
          check_in: (hp.checkin as string) || null,
          check_out: (hp.checkout as string) || null,
          numero_noches: hp.noches ? Number(hp.noches) : null,
          price: hp.coste ? Number(hp.coste) : null,
          website: String(hp.web ?? "") || null,
          google_maps_url: String(hp.google_maps_url ?? "") || mapsUrl(hp),
          address: String(hp.direccion ?? "") || null,
          lat: hp.lat ? Number(hp.lat) : null,
          lng: hp.lng ? Number(hp.lng) : null,
          enlace_busqueda_booking: bookingSearchUrl(String(hp.ciudad ?? ""), (hp.checkin as string) || null, (hp.checkout as string) || null, Number(f.viajeros) || 2),
          estado_reserva: "pending",
        });
      }

      // Transportes
      for (const t of proposal.json.transportes ?? []) {
        const tp = t as Record<string, unknown>;
        const origen = String(tp.origen ?? "");
        const destino = String(tp.destino ?? "");
        const tipo = String(tp.tipo ?? "other");
        await supabase.from("transports").insert({
          trip_id: tripId,
          user_id: user.id,
          city_origen_id: cityIdByName.get(origen.toLowerCase()) ?? null,
          city_destino_id: cityIdByName.get(destino.toLowerCase()) ?? null,
          nombre_ciudad_origen: origen || null,
          nombre_ciudad_destino: destino || null,
          fecha_transporte: (tp.fecha as string) || null,
          tipo_transporte: (["own_car","rental_car","train","bus","flight","ferry","metro","taxi","shared","other"].includes(tipo) ? tipo : "other") as "other",
          compania_operadora: String(tp.compania ?? "") || null,
          horario_salida: String(tp.salida ?? "") || null,
          horario_llegada: String(tp.llegada ?? "") || null,
          duracion_estimada_min: tp.duracion_min ? Number(tp.duracion_min) : null,
          coste_estimado: tp.coste ? Number(tp.coste) : null,
          moneda: f.moneda,
          enlace_reserva: transportSearchUrl(tipo, origen, destino, (tp.fecha as string) || null),
          estado_reserva: "pending",
        });
      }

      // Budget items — one row per concept + city
      const budgetItems = (proposal.json.presupuesto as { items?: Array<Record<string, unknown>> } | undefined)?.items ?? [];
      for (let i = 0; i < budgetItems.length; i++) {
        const b = budgetItems[i];
        const ciudadName = String(b.ciudad ?? "");
        await supabase.from("trip_budget_items").insert({
          trip_id: tripId,
          user_id: user.id,
          city_id: cityIdByName.get(ciudadName.toLowerCase()) ?? null,
          nombre_ciudad: ciudadName || null,
          concepto: String(b.concepto ?? "Concepto"),
          categoria: String(b.categoria ?? "") || null,
          amount_min: b.min != null ? Number(b.min) : null,
          amount_max: b.max != null ? Number(b.max) : null,
          moneda: String((proposal.json.presupuesto as { moneda?: string } | undefined)?.moneda ?? f.moneda),
          notas: String(b.notas ?? "") || null,
          position: i,
        });
      }

      // Export PDF + Word to Storage
      let pdfPath: string | null = null;
      let wordPath: string | null = null;
      try {
        setUploadingDocs(true);
        pdfPath = await uploadDoc(tripId, "pdf");
        wordPath = await uploadDoc(tripId, "word");
      } catch (e) {
        console.warn("Error al subir documentos", e);
      } finally {
        setUploadingDocs(false);
      }

      await supabase.from("trips").update({
        estado: "planned",
        pdf_storage_path: pdfPath,
        word_storage_path: wordPath,
        docs_generated_at: pdfPath || wordPath ? new Date().toISOString() : null,
      }).eq("id", tripId);
      toast.success("Viaje estructurado creado");
      navigate({ to: "/trips/$id", params: { id: tripId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al materializar el viaje");
    } finally {
      setMaterializing(false);
    }
  };

  const displayName = f.nombre || String((proposal?.json.viaje as { nombre?: string } | undefined)?.nombre ?? "Propuesta de viaje");
  const presupuestoEst = Number((proposal?.json.presupuesto as { total_estimado?: number } | undefined)?.total_estimado ?? 0);
  const presupuestoUsr = Number(f.presupuesto) || 0;
  const diferencia = presupuestoUsr && presupuestoEst ? presupuestoUsr - presupuestoEst : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl text-primary-foreground" style={{ background: "var(--gradient-primary)" }}>
          <Wand2 className="size-5" />
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Módulo</p>
          <h1 className="font-display text-3xl font-bold leading-tight">Generador inteligente de rutas</h1>
          <p className="text-sm text-muted-foreground">Diseña un viaje completo con IA: ciudades, alojamientos, transportes y presupuesto.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* Filtros */}
        <Card className="space-y-4 p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Filtros</h2>
          <div className="space-y-3">
            <div>
              <Label>Nombre del viaje (opcional)</Label>
              <Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ruta por los Balcanes" />
            </div>
            <div>
              <Label>Zona geográfica</Label>
              <Input value={f.zona} onChange={(e) => setF({ ...f, zona: e.target.value })} placeholder="Ej. Sur de Italia" />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label>Ciudad origen</Label>
                <Input value={f.ciudadOrigen} onChange={(e) => setF({ ...f, ciudadOrigen: e.target.value })} placeholder="Ej. Madrid" />
              </div>
              <div>
                <Label>Ciudad destino</Label>
                <Input
                  value={f.origenIgualDestino ? f.ciudadOrigen : f.ciudadDestino}
                  onChange={(e) => setF({ ...f, ciudadDestino: e.target.value })}
                  disabled={f.origenIgualDestino}
                  placeholder="Ej. Roma"
                />
              </div>
            </div>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={f.origenIgualDestino}
                onChange={(e) => setF({ ...f, origenIgualDestino: e.target.checked })}
              />
              La ciudad de origen y destino son la misma
            </label>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <Label>Ciudades</Label>
              </div>
              <div className="space-y-2">
                {f.ciudades.map((c, i) => (
                  <div key={i} className="rounded-md border p-2 space-y-1.5">
                    <div className="flex gap-1">
                      <Input value={c.nombre} onChange={(e) => updateCity(i, { nombre: e.target.value })} placeholder="Ciudad" className="h-8" />
                      <Button size="icon" variant="ghost" onClick={() => removeCity(i)}><Trash2 className="size-3.5" /></Button>
                    </div>
                    <select
                      value={c.alojamiento}
                      onChange={(e) => updateCity(i, { alojamiento: e.target.value as Alojamiento })}
                      className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {(Object.keys(ALOJ_LABEL) as Alojamiento[]).map((k) => (
                        <option key={k} value={k}>{ALOJ_LABEL[k]}</option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase text-muted-foreground">Noches pernocta</span>
                      <Input
                        type="number"
                        min={0}
                        value={c.noches ?? ""}
                        onChange={(e) => updateCity(i, { noches: e.target.value })}
                        placeholder="opcional"
                        className="h-7 w-24 text-xs"
                      />
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input type="checkbox" checked={c.pivote} onChange={(e) => updateCity(i, { pivote: e.target.checked })} />
                      Ciudad pivote (base de desplazamientos)
                    </label>
                  </div>
                ))}
                {!f.ciudades.length && (
                  <p className="text-xs text-muted-foreground">Sin ciudades específicas: la IA propondrá ciudades según la zona.</p>
                )}
                <Button size="sm" variant="outline" className="w-full" onClick={addCity}>
                  <Plus className="size-3.5" /> Añadir ciudad
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label>Fecha inicio</Label>
                <Input type="date" value={f.fechaInicio} onChange={(e) => setF({ ...f, fechaInicio: e.target.value })} />
              </div>
              <div>
                <Label>Fecha fin</Label>
                <Input type="date" value={f.fechaFin} onChange={(e) => setF({ ...f, fechaFin: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Duración (días)</Label>
              <Input type="number" min={1} value={f.duracion} onChange={(e) => setF({ ...f, duracion: e.target.value })} placeholder="Opcional" />
            </div>
            <div>
              <Label>Transporte principal</Label>
              <select
                value={f.transporte}
                onChange={(e) => setF({ ...f, transporte: e.target.value as Filtros["transporte"] })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Sin especificar</option>
                <option value="public">Transporte público</option>
                <option value="own">Transporte propio</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label>Presupuesto</Label>
                <Input type="number" min={0} value={f.presupuesto} onChange={(e) => setF({ ...f, presupuesto: e.target.value })} placeholder="Estima si vacío" />
              </div>
              <div>
                <Label>Moneda</Label>
                <select
                  value={f.moneda}
                  onChange={(e) => setF({ ...f, moneda: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {["EUR", "USD", "GBP", "JPY", "MXN", "ARS", "COP", "BRL", "CHF"].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label>Nº viajeros</Label>
              <Input type="number" min={1} value={f.viajeros} onChange={(e) => setF({ ...f, viajeros: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={f.restringirCiudades}
              onChange={(e) => setF({ ...f, restringirCiudades: e.target.checked })} />
            Restringir a las ciudades seleccionadas
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={f.usarRutas}
              onChange={(e) => setF({ ...f, usarRutas: e.target.checked })} />
            Usar las rutas ya creadas en esas ciudades
          </label>
          <Button className="w-full" onClick={() => generate()} disabled={loading}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {loading ? "Generando..." : "Generar propuesta con IA"}
          </Button>
        </Card>

        {/* Resultado */}
        <div className="space-y-4">
          {!proposal && !loading && (
            <Card className="p-10 text-center text-sm text-muted-foreground">
              Configura los filtros y pulsa <span className="font-medium">Generar propuesta con IA</span>. La consulta se realiza a través del módulo AI Hub usando el prompt <code className="font-mono">viajes</code>.
            </Card>
          )}
          {loading && (
            <Card className="p-10 text-center">
              <Loader2 className="mx-auto size-6 animate-spin text-primary" />
              <p className="mt-3 text-sm text-muted-foreground">La IA está trazando tu ruta…</p>
            </Card>
          )}
          {proposal && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => generate()} disabled={loading}><Sparkles className="size-3.5" /> Regenerar</Button>
                <Button variant="outline" onClick={() => generate({ soloNuevo: true })} disabled={loading}><Wand2 className="size-3.5" /> Regenerar solo lo nuevo</Button>
                <Button onClick={saveDraft} disabled={saving}><Save className="size-3.5" /> {saving ? "Guardando..." : savedTripId ? "Guardado" : "Guardar propuesta"}</Button>
                {savedTripId && (
                  <Button variant="secondary" disabled={saving || materializing}
                    onClick={async () => { await saveDraft(); await materialize(); }}>
                    <Cloud className="size-3.5" /> Guardar y sincronizar viaje
                  </Button>
                )}
                <Button variant="outline" onClick={() => exportProposalPDF(proposal, displayName)}><FileDown className="size-3.5" /> PDF</Button>
                <Button variant="outline" onClick={() => exportProposalWord(proposal, displayName)}><FileText className="size-3.5" /> Word</Button>
                <Button variant="default" onClick={materialize} disabled={materializing}>
                  {materializing ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                  {materializing ? "Creando viaje..." : "Generar viaje estructurado"}
                </Button>
              </div>

              {presupuestoUsr > 0 && presupuestoEst > 0 && diferencia < 0 && (
                <Card className="border-[color:var(--warning)]/40 bg-[color:var(--warning)]/5 p-3 text-sm">
                  <p className="font-medium">Presupuesto insuficiente</p>
                  <p className="text-muted-foreground">
                    Indicado: {presupuestoUsr} {f.moneda} · Estimado: {presupuestoEst} {f.moneda} · Diferencia: {diferencia} {f.moneda}
                  </p>
                </Card>
              )}

              <Tabs defaultValue="resumen" className="w-full">
                <TabsList className="grid w-full grid-cols-7 gap-0.5 p-1">
                  {([
                    ["resumen", "Resumen", FileText],
                    ["ciudades", "Ciudades", MapPin],
                    ["lugares", "Lugares", Landmark],
                    ["restaurantes", "Restaurantes", UtensilsCrossed],
                    ["hoteles", "Alojamientos", BedDouble],
                    ["transportes", "Transportes", Bus],
                    ["presupuesto", "Presupuesto", Wallet],
                  ] as const).map(([value, label, Icon]) => (
                    <TabsTrigger key={value} value={value} title={label} aria-label={label} className="min-w-0 gap-1.5 px-1.5">
                      <Icon className="size-4 shrink-0" />
                      <span className="hidden truncate xl:inline">{label}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value="resumen">
                  <Card className="p-4">
                    <Textarea
                      value={proposal.narrativa}
                      onChange={(e) => setProposal({ ...proposal, narrativa: e.target.value })}
                      rows={22}
                      className="font-mono text-xs"
                    />
                  </Card>
                </TabsContent>
                <TabsContent value="ciudades">
                  <JsonTable
                    rows={sortByOrden(proposal.json.ciudades ?? [])}
                    onChange={(rows) => setProposal({ ...proposal, json: { ...proposal.json, ciudades: rows } })}
                    columns={["orden", "nombre", "pais", "dias", "es_pivote", "tipo_alojamiento", "coste_estimado", "clima"]}
                  />
                </TabsContent>
                <TabsContent value="lugares">
                  <CityFilterBar
                    value={placesCityFilter}
                    onChange={setPlacesCityFilter}
                    cities={cityOrderedNames(proposal)}
                  />
                  <PlacesGroupedList
                    rows={proposal.json.lugares_interes ?? []}
                    order={cityOrderedNames(proposal)}
                    filter={placesCityFilter}
                    onChange={(rows) => setProposal({ ...proposal, json: { ...proposal.json, lugares_interes: rows } })}
                    kind="place"
                  />
                </TabsContent>
                <TabsContent value="restaurantes">
                  <CityFilterBar
                    value={restCityFilter}
                    onChange={setRestCityFilter}
                    cities={cityOrderedNames(proposal)}
                  />
                  <PlacesGroupedList
                    rows={proposal.json.restaurantes ?? []}
                    order={cityOrderedNames(proposal)}
                    filter={restCityFilter}
                    onChange={(rows) => setProposal({ ...proposal, json: { ...proposal.json, restaurantes: rows } })}
                    kind="restaurant"
                  />
                </TabsContent>
                <TabsContent value="hoteles">
                  <JsonTable
                    rows={proposal.json.hoteles ?? []}
                    onChange={(rows) => setProposal({ ...proposal, json: { ...proposal.json, hoteles: rows } })}
                    columns={["ciudad", "nombre", "zona", "checkin", "checkout", "noches", "coste", "web", "google_maps_url"]}
                    extraActions={(row) => (
                      <a href={bookingSearchUrl(String(row.ciudad ?? ""), row.checkin as string, row.checkout as string, Number(f.viajeros) || 2)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                        <ExternalLink className="size-3" /> Booking
                      </a>
                    )}
                  />
                </TabsContent>
                <TabsContent value="transportes">
                  <JsonTable
                    rows={proposal.json.transportes ?? []}
                    onChange={(rows) => setProposal({ ...proposal, json: { ...proposal.json, transportes: rows } })}
                    columns={["origen", "destino", "fecha", "tipo", "compania", "salida", "llegada", "duracion_min", "coste"]}
                    extraActions={(row) => (
                      <a href={transportSearchUrl(String(row.tipo ?? "other"), String(row.origen ?? ""), String(row.destino ?? ""), row.fecha as string)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                        <ExternalLink className="size-3" /> Buscar
                      </a>
                    )}
                  />
                </TabsContent>
                <TabsContent value="presupuesto">
                  <BudgetEditor
                    proposal={proposal}
                    cities={cityOrderedNames(proposal)}
                    moneda={f.moneda}
                    onChange={(items, total) =>
                      setProposal({
                        ...proposal,
                        json: {
                          ...proposal.json,
                          presupuesto: {
                            ...(proposal.json.presupuesto ?? {}),
                            moneda: f.moneda,
                            total_estimado: total,
                            items,
                          } as never,
                        },
                      })
                    }
                  />
                </TabsContent>
              </Tabs>

              <MapPreview points={collectPoints(proposal)} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function collectPoints(p: TripProposal) {
  const out: { name: string; lat: number; lng: number }[] = [];
  for (const c of p.json.ciudades ?? []) {
    const cc = c as Record<string, unknown>;
    if (cc.lat && cc.lng) out.push({ name: String(cc.nombre ?? ""), lat: Number(cc.lat), lng: Number(cc.lng) });
  }
  for (const l of p.json.lugares_interes ?? []) {
    const ll = l as Record<string, unknown>;
    if (ll.lat && ll.lng) out.push({ name: String(ll.nombre ?? ""), lat: Number(ll.lat), lng: Number(ll.lng) });
  }
  return out;
}

function mapsUrl(row: Record<string, unknown>): string | null {
  if (row.google_maps_url) return String(row.google_maps_url);
  if (row.lat && row.lng) return `https://www.google.com/maps?q=${Number(row.lat)},${Number(row.lng)}`;
  const q = [row.nombre, row.ciudad, row.direccion].filter(Boolean).join(" ");
  if (q) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  return null;
}

function sortByOrden(rows: Array<Record<string, unknown>>) {
  return rows.slice().sort((a, b) => Number(a.orden ?? 999) - Number(b.orden ?? 999));
}

function cityOrderedNames(p: TripProposal): string[] {
  return sortByOrden(p.json.ciudades ?? [])
    .map((c) => String(c.nombre ?? "").trim())
    .filter(Boolean);
}

function CityFilterBar({ value, onChange, cities }: { value: string; onChange: (v: string) => void; cities: string[] }) {
  if (!cities.length) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-1.5">
      <button
        onClick={() => onChange("")}
        className={`rounded-full border px-2.5 py-1 text-xs ${!value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}
      >Todas</button>
      {cities.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={`rounded-full border px-2.5 py-1 text-xs ${value.toLowerCase() === c.toLowerCase() ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}
        >{c}</button>
      ))}
    </div>
  );
}

function PlacesGroupedList({
  rows, order, filter, onChange, kind,
}: {
  rows: Array<Record<string, unknown>>;
  order: string[];
  filter: string;
  onChange: (rows: Array<Record<string, unknown>>) => void;
  kind: "place" | "restaurant";
}) {
  const visible = rows
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => !filter || String(r.ciudad ?? "").toLowerCase() === filter.toLowerCase());
  const groups = new Map<string, Array<{ r: Record<string, unknown>; idx: number }>>();
  for (const item of visible) {
    const key = String(item.r.ciudad ?? "Sin ciudad");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const sortedCities = Array.from(groups.keys()).sort((a, b) => {
    const ia = order.findIndex((x) => x.toLowerCase() === a.toLowerCase());
    const ib = order.findIndex((x) => x.toLowerCase() === b.toLowerCase());
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  const update = (idx: number, patch: Record<string, unknown>) => {
    const next = rows.slice();
    next[idx] = { ...next[idx], ...patch };
    onChange(next);
  };
  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx));
  const add = () => onChange([...rows, { ciudad: filter || order[0] || "", nombre: "" }]);
  return (
    <div className="space-y-4">
      {sortedCities.length === 0 && (
        <Card className="p-6 text-center text-sm text-muted-foreground">Sin elementos.</Card>
      )}
      {sortedCities.map((cityName) => (
        <Card key={cityName} className="p-3">
          <div className="mb-2 flex items-center gap-2">
            <MapPin className="size-4 text-primary" />
            <h3 className="font-semibold">{cityName}</h3>
            <span className="text-xs text-muted-foreground">({groups.get(cityName)!.length})</span>
          </div>
          <div className="space-y-2">
            {groups.get(cityName)!.map(({ r, idx }) => (
              <div key={idx} className="rounded-md border p-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <input
                    value={String(r.nombre ?? "")}
                    onChange={(e) => update(idx, { nombre: e.target.value })}
                    className="flex-1 rounded border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold focus:border-input focus:bg-background"
                  />
                  <div className="flex gap-1">
                    {mapsUrl(r) && (
                      <a href={mapsUrl(r)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] text-primary hover:bg-primary/10">
                        <MapPin className="size-3" /> Google Maps
                      </a>
                    )}
                    <Button size="icon" variant="ghost" onClick={() => remove(idx)}><Trash2 className="size-3.5" /></Button>
                  </div>
                </div>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 md:grid-cols-2">
                  {kind === "place" && (
                    <>
                      <LabeledInput label="Categoría" value={String(r.categoria ?? "")} onChange={(v) => update(idx, { categoria: v })} />
                      <LabeledInput label="Horario visita" value={String(r.horario_visita ?? "")} onChange={(v) => update(idx, { horario_visita: v })} />
                    </>
                  )}
                  {kind === "restaurant" && (
                    <>
                      <LabeledInput label="Cocina" value={String(r.cocina ?? "")} onChange={(v) => update(idx, { cocina: v })} />
                      <LabeledInput label="Horario" value={String(r.horario ?? "")} onChange={(v) => update(idx, { horario: v })} />
                    </>
                  )}
                  <LabeledText label="Descripción" value={String(r.descripcion ?? "")} onChange={(v) => update(idx, { descripcion: v })} />
                  <LabeledText label="Motivo para visitar" value={String(r.motivo_visita ?? "")} onChange={(v) => update(idx, { motivo_visita: v })} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
      <Button size="sm" variant="outline" onClick={add}><Plus className="size-3.5" /> Añadir {kind === "place" ? "lugar" : "restaurante"}</Button>
    </div>
  );
}

function LabeledInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase text-muted-foreground">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="h-7 rounded border border-input bg-background px-1.5" />
    </label>
  );
}
function LabeledText({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-0.5 md:col-span-2">
      <span className="text-[10px] uppercase text-muted-foreground">{label}</span>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} className="rounded border border-input bg-background px-1.5 py-1 text-xs" />
    </label>
  );
}

type BudgetItem = { concepto: string; ciudad?: string; categoria?: string; min?: number; max?: number; notas?: string };

function BudgetEditor({
  proposal, cities, moneda, onChange,
}: {
  proposal: TripProposal;
  cities: string[];
  moneda: string;
  onChange: (items: BudgetItem[], total: number) => void;
}) {
  const raw = (proposal.json.presupuesto as { items?: BudgetItem[]; total_estimado?: number } | undefined) ?? {};
  const items: BudgetItem[] = raw.items ?? [];
  const total = items.reduce((acc, it) => acc + ((Number(it.max) || Number(it.min) || 0)), 0);

  const update = (idx: number, patch: Partial<BudgetItem>) => {
    const next = items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    onChange(next, next.reduce((a, it) => a + (Number(it.max) || Number(it.min) || 0), 0));
  };
  const add = (categoria?: string) => {
    const next = [...items, { concepto: "Nuevo concepto", ciudad: cities[0] ?? "", categoria: categoria ?? "other", min: 0, max: 0 }];
    onChange(next, next.reduce((a, it) => a + (Number(it.max) || Number(it.min) || 0), 0));
  };
  const remove = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    onChange(next, next.reduce((a, it) => a + (Number(it.max) || Number(it.min) || 0), 0));
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm">
          <span className="text-muted-foreground">Total estimado: </span>
          <span className="font-semibold">{total.toLocaleString()} {moneda}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => add("hotel")}><Plus className="size-3" /> Hotel</Button>
          <Button size="sm" variant="outline" onClick={() => add("food")}><Plus className="size-3" /> Comidas</Button>
          <Button size="sm" variant="outline" onClick={() => add("transport")}><Plus className="size-3" /> Transporte</Button>
          <Button size="sm" variant="outline" onClick={() => add("activity")}><Plus className="size-3" /> Actividad</Button>
          <Button size="sm" variant="outline" onClick={() => add("other")}><Plus className="size-3" /> Otro</Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-2 py-1.5">Concepto</th>
              <th className="px-2 py-1.5">Ciudad</th>
              <th className="px-2 py-1.5">Categoría</th>
              <th className="px-2 py-1.5 w-20">Min</th>
              <th className="px-2 py-1.5 w-20">Max</th>
              <th className="px-2 py-1.5">Notas</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={7} className="px-2 py-6 text-center text-muted-foreground">Sin líneas de presupuesto. Añade una con los botones de arriba.</td></tr>
            )}
            {items.map((it, idx) => (
              <tr key={idx} className="border-b last:border-0">
                <td className="px-1 py-1"><input className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" value={it.concepto ?? ""} onChange={(e) => update(idx, { concepto: e.target.value })} /></td>
                <td className="px-1 py-1"><input list="cities-list" className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" value={it.ciudad ?? ""} onChange={(e) => update(idx, { ciudad: e.target.value })} /></td>
                <td className="px-1 py-1"><input className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" value={it.categoria ?? ""} onChange={(e) => update(idx, { categoria: e.target.value })} /></td>
                <td className="px-1 py-1"><input type="number" className="h-7 w-full rounded border border-transparent bg-transparent px-1 text-right focus:border-input focus:bg-background" value={it.min ?? ""} onChange={(e) => update(idx, { min: e.target.value === "" ? undefined : Number(e.target.value) })} /></td>
                <td className="px-1 py-1"><input type="number" className="h-7 w-full rounded border border-transparent bg-transparent px-1 text-right focus:border-input focus:bg-background" value={it.max ?? ""} onChange={(e) => update(idx, { max: e.target.value === "" ? undefined : Number(e.target.value) })} /></td>
                <td className="px-1 py-1"><input className="h-7 w-full rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background" value={it.notas ?? ""} onChange={(e) => update(idx, { notas: e.target.value })} /></td>
                <td className="px-1 py-1 text-right"><Button size="icon" variant="ghost" onClick={() => remove(idx)}><Trash2 className="size-3.5" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="cities-list">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      </div>
    </Card>
  );
}

function MapPreview({ points }: { points: { name: string; lat: number; lng: number }[] }) {
  if (!points.length) return null;
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium"><MapPin className="size-4" /> Ubicaciones ({points.length})</div>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {points.map((p, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="font-medium text-foreground">{p.name || "—"}</span>
            <a className="text-primary hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${p.lat},${p.lng}`}>
              {p.lat.toFixed(3)}, {p.lng.toFixed(3)}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function JsonTable({
  rows,
  columns,
  onChange,
  extraActions,
}: {
  rows: Array<Record<string, unknown>>;
  columns: string[];
  onChange: (rows: Array<Record<string, unknown>>) => void;
  extraActions?: (row: Record<string, unknown>) => React.ReactNode;
}) {
  const cols = useMemo(() => columns, [columns]);
  const update = (i: number, col: string, value: string) => {
    const next = rows.slice();
    next[i] = { ...next[i], [col]: value };
    onChange(next);
  };
  const addRow = () => onChange([...rows, Object.fromEntries(cols.map((c) => [c, ""])) as Record<string, unknown>]);
  const remove = (i: number) => onChange(rows.filter((_, idx) => idx !== i));
  return (
    <Card className="overflow-x-auto p-2">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b">
            {cols.map((c) => <th key={c} className="px-2 py-1.5 text-left font-medium text-muted-foreground">{c}</th>)}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              {cols.map((c) => (
                <td key={c} className="px-1 py-1">
                  <input
                    value={String(r[c] ?? "")}
                    onChange={(e) => update(i, c, e.target.value)}
                    className="h-7 w-full min-w-24 rounded border border-transparent bg-transparent px-1 focus:border-input focus:bg-background"
                  />
                </td>
              ))}
              <td className="px-1 py-1 whitespace-nowrap text-right">
                {extraActions?.(r)}
                <Button size="icon" variant="ghost" onClick={() => remove(i)}><Trash2 className="size-3.5" /></Button>
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr><td colSpan={cols.length + 1} className="px-2 py-4 text-center text-muted-foreground">Sin datos.</td></tr>
          )}
        </tbody>
      </table>
      <div className="mt-2">
        <Button size="sm" variant="ghost" onClick={addRow}><Plus className="size-3.5" /> Añadir fila</Button>
      </div>
    </Card>
  );
}
