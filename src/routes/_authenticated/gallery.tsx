import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Upload, Camera, X, Share2, Lock, Globe, Star, Grid3x3, GalleryHorizontal,
  ChevronLeft, ChevronRight, FileSpreadsheet, Instagram, Mail, MessageCircle,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { HeicImage } from "@/components/HeicImage";
import { convertHeicToJpeg, isHeicSource } from "@/lib/heic";
import { ShareDialog } from "@/components/ShareDialog";

export const Route = createFileRoute("/_authenticated/gallery")({
  head: () => ({ meta: [{ title: "Galería · Atlas" }] }),
  ssr: false,
  component: GalleryPage,
});

declare global {
  interface Window { instgrm?: { Embeds?: { process: () => void } } }
}
function loadInstagramScript() {
  if (typeof window === "undefined") return;
  if (window.instgrm?.Embeds) { window.instgrm.Embeds.process(); return; }
  const existing = document.querySelector<HTMLScriptElement>('script[src*="instagram.com/embed.js"]');
  if (existing) { existing.addEventListener("load", () => window.instgrm?.Embeds?.process()); return; }
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.instagram.com/embed.js";
  s.onload = () => window.instgrm?.Embeds?.process();
  document.body.appendChild(s);
}

type Visibility = "private" | "public";
type PhotoCategory = "beach" | "experience" | "food" | "monument" | "museum" | "nature" | "other";
type TripOption = { id: string; name: string };
type CityOption = { id: string; name: string; country: string | null; lat: number | null; lng: number | null };

type Item = {
  id: string;
  kind: "photo" | "instagram";
  user_id: string;
  caption: string | null;
  city_id: string | null;
  trip_id: string | null;
  city_name: string | null;
  country: string | null;
  created_at: string;
  taken_at: string | null;
  visibility: Visibility;
  // photo-only
  storage_path?: string;
  category?: PhotoCategory | null;
  // instagram-only
  url?: string;
};

const CATEGORIES = [
  { value: "all", label: "Todas" },
  { value: "monument", label: "Monumentos" },
  { value: "food", label: "Gastronomía" },
  { value: "nature", label: "Naturaleza" },
  { value: "museum", label: "Museos" },
  { value: "beach", label: "Playas" },
  { value: "experience", label: "Experiencias" },
  { value: "other", label: "Otras" },
];

function GalleryPage() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const excelRef = useRef<HTMLInputElement>(null);

  const [viewMode, setViewMode] = useState<"grid" | "carousel">("grid");
  const [typeFilter, setTypeFilter] = useState<"all" | "photo" | "instagram">("all");
  const [category, setCategory] = useState("all");
  const [textFilter, setTextFilter] = useState("");
  const [sort, setSort] = useState<"date_desc" | "date_asc" | "name_asc" | "favorites">("date_desc");
  const [uploading, setUploading] = useState(false);
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadTripId, setUploadTripId] = useState<string>("none");
  const [uploadCityId, setUploadCityId] = useState<string>("none");
  const [uploadVisibility, setUploadVisibility] = useState<Visibility>("private");

  const [lightbox, setLightbox] = useState<Item | null>(null);
  const [editingCaption, setEditingCaption] = useState("");
  const [editingCountry, setEditingCountry] = useState("");
  const [editingCityName, setEditingCityName] = useState("");
  const [editingTripId, setEditingTripId] = useState<string>("none");
  const [editingCityId, setEditingCityId] = useState<string>("none");
  const [editingVisibility, setEditingVisibility] = useState<Visibility>("private");
  const [editingTakenAt, setEditingTakenAt] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const [instaOpen, setInstaOpen] = useState(false);
  const [instaUrl, setInstaUrl] = useState("");
  const [instaCaption, setInstaCaption] = useState("");
  const [instaCountry, setInstaCountry] = useState("");
  const [instaCityName, setInstaCityName] = useState("");
  const [instaTakenAt, setInstaTakenAt] = useState("");

  const { data: userId } = useQuery({
    queryKey: ["current-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const { data: trips } = useQuery({
    queryKey: ["trips-options"],
    queryFn: async () => ((await supabase.from("trips").select("id,name").order("created_at", { ascending: false })).data ?? []) as TripOption[],
  });

  const { data: cities } = useQuery({
    queryKey: ["cities-options"],
    queryFn: async () => ((await supabase.from("cities").select("id,name,country,lat,lng").order("name")).data ?? []) as CityOption[],
  });

  const { data: photos } = useQuery({
    queryKey: ["photos-all"],
    queryFn: async () => {
      const { data } = await supabase.from("photos").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: embeds } = useQuery({
    queryKey: ["embeds-all"],
    queryFn: async () => {
      const { data } = await supabase.from("instagram_embeds").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { data: favorites } = useQuery({
    queryKey: ["user-favorites", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase.from("user_favorites").select("*").eq("user_id", userId!);
      return data ?? [];
    },
  });
  const favSet = useMemo(() => new Set((favorites ?? []).map((f: any) => `${f.target_type}:${f.target_id}`)), [favorites]);

  const items: Item[] = useMemo(() => {
    const p = (photos ?? []).map((r: any): Item => ({
      id: r.id,
      kind: "photo",
      user_id: r.user_id,
      caption: r.caption,
      city_id: r.city_id,
      trip_id: r.trip_id,
      city_name: r.city_name ?? (cities?.find((c) => c.id === r.city_id)?.name ?? null),
      country: r.country ?? (cities?.find((c) => c.id === r.city_id)?.country ?? null),
      created_at: r.created_at,
      taken_at: r.taken_at,
      visibility: r.visibility,
      storage_path: r.storage_path,
      category: r.category,
    }));
    const e = (embeds ?? []).map((r: any): Item => ({
      id: r.id,
      kind: "instagram",
      user_id: r.user_id,
      caption: r.caption,
      city_id: r.city_id,
      trip_id: r.trip_id,
      city_name: r.city_name ?? (cities?.find((c) => c.id === r.city_id)?.name ?? null),
      country: r.country ?? (cities?.find((c) => c.id === r.city_id)?.country ?? null),
      created_at: r.created_at,
      taken_at: r.taken_at,
      visibility: r.visibility,
      url: r.url,
    }));
    return [...p, ...e];
  }, [photos, embeds, cities]);

  const filtered = useMemo(() => {
    let out = items;
    if (typeFilter !== "all") out = out.filter((it) => it.kind === typeFilter);
    if (category !== "all") out = out.filter((it) => it.kind === "photo" && it.category === category);
    if (textFilter.trim()) {
      const q = textFilter.trim().toLowerCase();
      out = out.filter((it) =>
        (it.caption ?? "").toLowerCase().includes(q) ||
        (it.city_name ?? "").toLowerCase().includes(q) ||
        (it.country ?? "").toLowerCase().includes(q),
      );
    }
    const dateKey = (it: Item) => new Date(it.taken_at ?? it.created_at).getTime();
    const isFav = (it: Item) => favSet.has(`${it.kind}:${it.id}`);
    if (sort === "date_desc") out = out.slice().sort((a, b) => dateKey(b) - dateKey(a));
    else if (sort === "date_asc") out = out.slice().sort((a, b) => dateKey(a) - dateKey(b));
    else if (sort === "name_asc") out = out.slice().sort((a, b) =>
      (`${a.country ?? ""} ${a.city_name ?? ""}`).localeCompare(`${b.country ?? ""} ${b.city_name ?? ""}`),
    );
    else if (sort === "favorites") out = out.slice().sort((a, b) => Number(isFav(b)) - Number(isFav(a)) || dateKey(b) - dateKey(a));
    return out;
  }, [items, typeFilter, category, textFilter, sort, favSet]);

  useEffect(() => {
    if (filtered.some((i) => i.kind === "instagram")) loadInstagramScript();
  }, [filtered]);

  const toggleFavorite = async (it: Item) => {
    if (!userId) return;
    const key = `${it.kind}:${it.id}`;
    if (favSet.has(key)) {
      await supabase.from("user_favorites").delete().eq("user_id", userId).eq("target_type", it.kind).eq("target_id", it.id);
    } else {
      await supabase.from("user_favorites").insert({ user_id: userId, target_type: it.kind, target_id: it.id });
    }
    qc.invalidateQueries({ queryKey: ["user-favorites", userId] });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setUploading(false); return; }
    let ok = 0, fail = 0;
    for (const file of files) {
      let toUpload: Blob = file;
      let ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const isHeic = isHeicSource(file.name, file.type);
      if (isHeic) {
        try { toUpload = await convertHeicToJpeg(file); ext = "jpg"; }
        catch { fail++; continue; }
      }
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("travel-photos").upload(path, toUpload, {
        upsert: false, contentType: isHeic ? "image/jpeg" : file.type || undefined,
      });
      if (upErr) { fail++; continue; }
      const { data: { publicUrl } } = supabase.storage.from("travel-photos").getPublicUrl(path);
      const city = cities?.find((c) => c.id === uploadCityId);
      const { error: insErr } = await supabase.from("photos").insert({
        user_id: user.id,
        storage_path: path,
        url: publicUrl,
        category: "other",
        caption: uploadCaption.trim() || null,
        trip_id: uploadTripId !== "none" ? uploadTripId : null,
        city_id: uploadCityId !== "none" ? uploadCityId : null,
        city_name: city?.name ?? null,
        country: city?.country ?? null,
        visibility: uploadVisibility,
        lat: uploadCityId !== "none" ? (city?.lat ?? null) : null,
        lng: uploadCityId !== "none" ? (city?.lng ?? null) : null,
      });
      if (insErr) fail++; else ok++;
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    setUploadCaption("");
    if (ok) toast.success(`${ok} foto${ok > 1 ? "s" : ""} subida${ok > 1 ? "s" : ""}`);
    if (fail) toast.error(`${fail} fallos`);
    qc.invalidateQueries({ queryKey: ["photos-all"] });
  };

  const openLightbox = (it: Item) => {
    setLightbox(it);
    setEditingCaption(it.caption ?? "");
    setEditingCountry(it.country ?? "");
    setEditingCityName(it.city_name ?? "");
    setEditingTripId(it.trip_id ?? "none");
    setEditingCityId(it.city_id ?? "none");
    setEditingVisibility(it.visibility);
    setEditingTakenAt(it.taken_at ? it.taken_at.slice(0, 10) : "");
  };

  const saveItem = async () => {
    if (!lightbox) return;
    setSaving(true);
    const patch = {
      caption: editingCaption.trim() || null,
      trip_id: editingTripId !== "none" ? editingTripId : null,
      city_id: editingCityId !== "none" ? editingCityId : null,
      country: editingCountry.trim() || null,
      city_name: editingCityName.trim() || null,
      visibility: editingVisibility,
      taken_at: editingTakenAt ? new Date(editingTakenAt).toISOString() : null,
    };
    const table = lightbox.kind === "photo" ? "photos" : "instagram_embeds";
    const { error } = await supabase.from(table).update(patch as never).eq("id", lightbox.id);
    setSaving(false);
    if (error) { toast.error("No se pudo guardar"); return; }
    toast.success("Actualizado");
    setLightbox({ ...lightbox, ...patch });
    qc.invalidateQueries({ queryKey: ["photos-all"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const deleteItem = async () => {
    if (!lightbox) return;
    if (!confirm("¿Eliminar este elemento?")) return;
    const table = lightbox.kind === "photo" ? "photos" : "instagram_embeds";
    const { error } = await supabase.from(table).delete().eq("id", lightbox.id);
    if (error) return toast.error(error.message);
    toast.success("Eliminado");
    setLightbox(null);
    qc.invalidateQueries({ queryKey: ["photos-all"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const addInstagram = async () => {
    if (!/^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(instaUrl.trim())) {
      toast.error("URL de Instagram no válida");
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("instagram_embeds").insert({
      user_id: user.id,
      url: instaUrl.trim().split("?")[0],
      caption: instaCaption.trim() || null,
      country: instaCountry.trim() || null,
      city_name: instaCityName.trim() || null,
      taken_at: instaTakenAt ? new Date(instaTakenAt).toISOString() : null,
      visibility: uploadVisibility,
    });
    if (error) return toast.error(error.message);
    toast.success("Post añadido");
    setInstaOpen(false);
    setInstaUrl(""); setInstaCaption(""); setInstaCountry(""); setInstaCityName(""); setInstaTakenAt("");
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const payload: Array<Record<string, unknown>> = [];
      for (const r of rows) {
        const url = String(r.url ?? r.URL ?? r.Url ?? "").trim().split("?")[0];
        if (!/^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(url)) continue;
        const rawDate = r.fecha ?? r.date ?? r.Date;
        let taken_at: string | null = null;
        if (rawDate) {
          if (typeof rawDate === "number") {
            // Excel serial date
            const d = XLSX.SSF.parse_date_code(rawDate);
            if (d) taken_at = new Date(Date.UTC(d.y, d.m - 1, d.d, d.H || 0, d.M || 0)).toISOString();
          } else {
            const d = new Date(String(rawDate));
            if (!Number.isNaN(d.getTime())) taken_at = d.toISOString();
          }
        }
        const loc = String(r.ubicacion ?? r.ubicación ?? r.location ?? r.Location ?? "").trim();
        let country: string | null = null, city_name: string | null = null;
        if (loc.includes(",")) {
          const parts = loc.split(",").map((s) => s.trim());
          city_name = parts[0] || null;
          country = parts[1] || null;
        } else if (loc) {
          city_name = loc;
        }
        // optional city + trip references (by name)
        let city_id: string | null = null, trip_id: string | null = null;
        const cityRef = String(r.ciudad ?? r.city ?? "").trim();
        if (cityRef && cities?.length) {
          const match = cities.find((c) => c.name.toLowerCase() === cityRef.toLowerCase());
          if (match) { city_id = match.id; if (!city_name) city_name = match.name; if (!country) country = match.country; }
          else if (!city_name) city_name = cityRef;
        }
        const tripRef = String(r.viaje ?? r.trip ?? "").trim();
        if (tripRef && trips?.length) {
          const match = trips.find((t) => t.name.toLowerCase() === tripRef.toLowerCase());
          if (match) trip_id = match.id;
        }
        payload.push({
          user_id: user.id,
          url,
          caption: String(r.comentario ?? r.caption ?? r.Caption ?? "").trim() || null,
          taken_at,
          country,
          city_name,
          city_id,
          trip_id,
          visibility: uploadVisibility,
        });
      }
      if (!payload.length) { toast.error("No se encontraron filas válidas en el Excel"); return; }
      const { error } = await supabase.from("instagram_embeds").insert(payload as never);
      if (error) return toast.error(error.message);
      toast.success(`${payload.length} publicaciones importadas`);
      if (excelRef.current) excelRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["embeds-all"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al leer el Excel");
    }
  };

  const shareItem = (channel: "wa" | "mail", it: Item) => {
    const link = it.kind === "instagram" ? it.url ?? "" : signedOrPublicUrl(it);
    const text = `${it.caption ?? ""} ${link}`.trim();
    if (channel === "wa") {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    } else {
      window.open(`mailto:?subject=${encodeURIComponent("Compartido desde Atlas")}&body=${encodeURIComponent(text)}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Memorias</p>
          <h1 className="mt-2 font-display text-4xl font-bold">Galería</h1>
          <p className="text-sm text-muted-foreground">Fotos y publicaciones de Instagram unificadas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-input p-0.5">
            <button
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs ${viewMode === "grid" ? "bg-secondary text-foreground" : "text-muted-foreground"}`}
            ><Grid3x3 className="h-3.5 w-3.5" /> Cuadrícula</button>
            <button
              onClick={() => setViewMode("carousel")}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs ${viewMode === "carousel" ? "bg-secondary text-foreground" : "text-muted-foreground"}`}
            ><GalleryHorizontal className="h-3.5 w-3.5" /> Carrusel</button>
          </div>
          <Button size="sm" variant="outline" onClick={() => setInstaOpen((v) => !v)}>
            <Instagram className="h-4 w-4" /> Añadir post
          </Button>
          <input ref={excelRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleExcelUpload} />
          <Button size="sm" variant="outline" onClick={() => excelRef.current?.click()}>
            <FileSpreadsheet className="h-4 w-4" /> Importar Excel
          </Button>
          <input ref={fileRef} type="file" multiple accept="image/*,.heic,.heif,image/heic,image/heif" className="hidden" onChange={handleUpload} />
          <Button size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Upload className="h-4 w-4" /> {uploading ? "Subiendo…" : "Subir fotos"}
          </Button>
        </div>
      </div>

      {/* Bulk-upload options + filters */}
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-3 md:grid-cols-[1fr_1fr_1fr_1fr_1fr_1fr]">
        <Input value={uploadCaption} onChange={(e) => setUploadCaption(e.target.value)} placeholder="Pie de foto (subida)" />
        <Select value={uploadTripId} onValueChange={setUploadTripId}>
          <SelectTrigger><SelectValue placeholder="Viaje" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin viaje</SelectItem>
            {trips?.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={uploadCityId} onValueChange={setUploadCityId}>
          <SelectTrigger><SelectValue placeholder="Ciudad" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sin ciudad</SelectItem>
            {cities?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.country ? `, ${c.country}` : ""}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={uploadVisibility} onValueChange={(v) => setUploadVisibility(v as Visibility)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="private">Privada</SelectItem>
            <SelectItem value="public">Pública</SelectItem>
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
        </Select>
        <Input value={textFilter} onChange={(e) => setTextFilter(e.target.value)} placeholder="Buscar por texto, país o ciudad…" />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Tipo:</span>
        {(["all", "photo", "instagram"] as const).map((t) => (
          <button key={t} onClick={() => setTypeFilter(t)} className={`rounded-full border px-3 py-1 text-xs ${typeFilter === t ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}>
            {t === "all" ? "Todos" : t === "photo" ? "Fotos" : "Instagram"}
          </button>
        ))}
        <span className="ml-4 text-muted-foreground">Orden:</span>
        <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
          <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="date_desc">Fecha (más reciente)</SelectItem>
            <SelectItem value="date_asc">Fecha (más antiguo)</SelectItem>
            <SelectItem value="name_asc">País / ciudad (A-Z)</SelectItem>
            <SelectItem value="favorites">Favoritos primero</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">{filtered.length} elementos</span>
      </div>

      {instaOpen && (
        <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 md:grid-cols-6">
          <Input placeholder="https://www.instagram.com/p/…" value={instaUrl} onChange={(e) => setInstaUrl(e.target.value)} />
          <Input placeholder="Comentario" value={instaCaption} onChange={(e) => setInstaCaption(e.target.value)} />
          <Input placeholder="País" value={instaCountry} onChange={(e) => setInstaCountry(e.target.value)} />
          <Input placeholder="Ciudad" value={instaCityName} onChange={(e) => setInstaCityName(e.target.value)} />
          <Input type="date" value={instaTakenAt} onChange={(e) => setInstaTakenAt(e.target.value)} />
          <Button onClick={addInstagram}>Añadir</Button>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        <strong>Excel:</strong> columnas esperadas <code>url</code>, <code>fecha</code>, <code>ubicacion</code> (Ciudad, País), <code>comentario</code>. Opcionales: <code>ciudad</code>, <code>viaje</code>.
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Camera className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">No hay elementos con estos filtros.</p>
        </div>
      ) : viewMode === "grid" ? (
        <div className="columns-1 gap-4 sm:columns-2 md:columns-3 lg:columns-4 [&>*]:mb-4">
          {filtered.map((it) => (
            <CardItem key={`${it.kind}:${it.id}`} it={it} favSet={favSet} onOpen={openLightbox} onFav={toggleFavorite} onShare={shareItem} />
          ))}
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4">
          {filtered.map((it) => (
            <div key={`${it.kind}:${it.id}`} className="w-72 shrink-0 snap-start">
              <CardItem it={it} favSet={favSet} onOpen={openLightbox} onFav={toggleFavorite} onShare={shareItem} />
            </div>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6" onClick={() => setLightbox(null)}>
          <button className="absolute right-6 top-6 rounded-full bg-white/10 p-2 text-cream hover:bg-white/20" onClick={() => setLightbox(null)}><X /></button>
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-4 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {lightbox.kind === "photo" ? (
              <HeicImage storagePath={lightbox.storage_path!} alt={lightbox.caption ?? ""} className="mx-auto max-h-[65vh] w-auto max-w-full rounded-lg object-contain" />
            ) : (
              <div className="mx-auto max-h-[65vh] w-full max-w-md overflow-hidden rounded-lg bg-white">
                <blockquote className="instagram-media" data-instgrm-permalink={lightbox.url} data-instgrm-version="14" style={{ background: "#FFF", border: 0, margin: 0, minWidth: "100%", padding: 0 }}>
                  <a href={lightbox.url} target="_blank" rel="noreferrer">Ver en Instagram</a>
                </blockquote>
              </div>
            )}
            <div className="grid gap-3 rounded-xl bg-white/5 p-4 md:grid-cols-2">
              <Textarea value={editingCaption} onChange={(e) => setEditingCaption(e.target.value)} placeholder="Pie de foto / comentario" rows={2} className="md:col-span-2 bg-white/10 text-cream placeholder:text-cream/50 border-white/20" />
              <Input value={editingCountry} onChange={(e) => setEditingCountry(e.target.value)} placeholder="País" className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20" />
              <Input value={editingCityName} onChange={(e) => setEditingCityName(e.target.value)} placeholder="Ciudad" className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20" />
              <Select value={editingTripId} onValueChange={setEditingTripId}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20"><SelectValue placeholder="Viaje" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin viaje</SelectItem>
                  {trips?.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={editingCityId} onValueChange={setEditingCityId}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20"><SelectValue placeholder="Ciudad relacionada" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin ciudad</SelectItem>
                  {cities?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.country ? `, ${c.country}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={editingVisibility} onValueChange={(v) => setEditingVisibility(v as Visibility)}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Privada</SelectItem>
                  <SelectItem value="public">Pública</SelectItem>
                </SelectContent>
              </Select>
              <Input type="date" value={editingTakenAt} onChange={(e) => setEditingTakenAt(e.target.value)} placeholder="Fecha" className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20" />
              <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => shareItem("wa", lightbox)} className="border-white/20 bg-white/10 text-cream hover:bg-white/20"><MessageCircle className="h-4 w-4" /> WhatsApp</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => shareItem("mail", lightbox)} className="border-white/20 bg-white/10 text-cream hover:bg-white/20"><Mail className="h-4 w-4" /> Email</Button>
                {lightbox.kind === "photo" && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setShareOpen(true)} className="border-white/20 bg-white/10 text-cream hover:bg-white/20"><Share2 className="h-4 w-4" /> Acceso</Button>
                )}
                <Button size="sm" variant="destructive" onClick={deleteItem}><Trash2 className="h-4 w-4" /> Eliminar</Button>
                <Button size="sm" onClick={saveItem} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {lightbox?.kind === "photo" && (
        <ShareDialog open={shareOpen} onOpenChange={setShareOpen} resourceType="photo" resourceId={lightbox.id} ownerUserId={lightbox.user_id} />
      )}
    </div>
  );
}

function signedOrPublicUrl(it: Item): string {
  if (it.kind === "instagram") return it.url ?? "";
  if (!it.storage_path) return "";
  const { data } = supabase.storage.from("travel-photos").getPublicUrl(it.storage_path);
  return data.publicUrl;
}

function CardItem({
  it, favSet, onOpen, onFav, onShare,
}: {
  it: Item;
  favSet: Set<string>;
  onOpen: (it: Item) => void;
  onFav: (it: Item) => void;
  onShare: (channel: "wa" | "mail", it: Item) => void;
}) {
  const isFav = favSet.has(`${it.kind}:${it.id}`);
  return (
    <div className="group relative block w-full overflow-hidden rounded-xl bg-secondary shadow-soft break-inside-avoid">
      <button onClick={() => onOpen(it)} className="block w-full text-left">
        {it.kind === "photo" ? (
          <HeicImage storagePath={it.storage_path!} alt={it.caption ?? ""} className="block w-full h-auto transition-transform group-hover:scale-[1.02]" />
        ) : (
          <div className="bg-white">
            <blockquote className="instagram-media" data-instgrm-permalink={it.url} data-instgrm-version="14" style={{ background: "#FFF", border: 0, margin: 0, minWidth: "100%", padding: 0 }}>
              <a href={it.url} target="_blank" rel="noreferrer">Ver en Instagram</a>
            </blockquote>
          </div>
        )}
        {(it.caption || it.city_name || it.country) && (
          <div className="p-3 text-left text-sm">
            {it.caption && <p className="line-clamp-2">{it.caption}</p>}
            {(it.city_name || it.country) && (
              <p className="mt-1 text-xs text-muted-foreground">{[it.city_name, it.country].filter(Boolean).join(", ")}</p>
            )}
          </div>
        )}
      </button>
      <div className="absolute right-2 top-2 flex gap-1 opacity-90">
        <button
          onClick={(e) => { e.stopPropagation(); onFav(it); }}
          title={isFav ? "Quitar favorito" : "Marcar favorito"}
          className="rounded-full bg-background/80 p-1.5 shadow-soft backdrop-blur transition hover:bg-background"
        >
          <Star className={`h-4 w-4 ${isFav ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground"}`} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onShare("wa", it); }}
          title="Compartir en WhatsApp"
          className="rounded-full bg-background/80 p-1.5 shadow-soft backdrop-blur transition hover:bg-background"
        >
          <MessageCircle className="h-4 w-4 text-muted-foreground" />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onShare("mail", it); }}
          title="Compartir por email"
          className="rounded-full bg-background/80 p-1.5 shadow-soft backdrop-blur transition hover:bg-background"
        >
          <Mail className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>
      <div className="absolute left-2 top-2 flex gap-1">
        {it.visibility === "public" ? <span className="rounded bg-background/80 px-1.5 py-0.5 text-[10px] backdrop-blur"><Globe className="inline h-3 w-3" /> pública</span> : <span className="rounded bg-background/80 px-1.5 py-0.5 text-[10px] backdrop-blur"><Lock className="inline h-3 w-3" /> privada</span>}
        {it.kind === "instagram" && <span className="rounded bg-background/80 px-1.5 py-0.5 text-[10px] backdrop-blur"><Instagram className="inline h-3 w-3" /></span>}
      </div>
    </div>
  );
}

// Keep chevron icons imported so tree-shaking preserves them; used implicitly if we ever add nav buttons.
void ChevronLeft; void ChevronRight;