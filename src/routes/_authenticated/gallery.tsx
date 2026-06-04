import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Upload, Camera, X, MapPin, Share2, Lock, Globe } from "lucide-react";
import { toast } from "sonner";
import { HeicImage } from "@/components/HeicImage";
import { convertHeicToJpeg, isHeicSource } from "@/lib/heic";
import { ShareDialog } from "@/components/ShareDialog";

export const Route = createFileRoute("/_authenticated/gallery")({
  head: () => ({ meta: [{ title: "Galería · Atlas" }] }),
  ssr: false,
  component: GalleryPage,
});

const persistedHeicPhotos = new Set<string>();

type TripOption = { id: string; name: string };
type CityOption = {
  id: string;
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
};
type PhotoCategory = "beach" | "experience" | "food" | "monument" | "museum" | "nature" | "other";
type Visibility = "private" | "public";
type Photo = {
  id: string;
  trip_id: string | null;
  city_id: string | null;
  storage_path: string;
  url: string;
  caption: string | null;
  category: PhotoCategory | null;
  lat: number | null;
  lng: number | null;
  visibility: Visibility;
  user_id: string;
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
  const [filter, setFilter] = useState("all");
  const [uploading, setUploading] = useState(false);
  const [lightbox, setLightbox] = useState<Photo | null>(null);
  const [uploadCaption, setUploadCaption] = useState("");
  const [editingCaption, setEditingCaption] = useState("");
  const [editingTripId, setEditingTripId] = useState<string>("none");
  const [editingCityId, setEditingCityId] = useState<string>("none");
  const [editingLocation, setEditingLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadTripId, setUploadTripId] = useState<string>("none");
  const [uploadCityId, setUploadCityId] = useState<string>("none");
  const [uploadVisibility, setUploadVisibility] = useState<Visibility>("private");
  const [editingVisibility, setEditingVisibility] = useState<Visibility>("private");
  const [shareOpen, setShareOpen] = useState(false);

  const { data: trips } = useQuery({
    queryKey: ["trips-options"],
    queryFn: async () => {
      const { data } = await supabase
        .from("trips")
        .select("id,name")
        .order("created_at", { ascending: false });
      return (data ?? []) as TripOption[];
    },
  });

  const { data: cities } = useQuery({
    queryKey: ["cities-options"],
    queryFn: async () => {
      const { data } = await supabase
        .from("cities")
        .select("id,name,country,lat,lng")
        .order("name");
      return (data ?? []) as CityOption[];
    },
  });

  const { data: photos } = useQuery({
    queryKey: ["photos", filter],
    queryFn: async () => {
      const base = supabase.from("photos").select("*").order("created_at", { ascending: false });
      const q = filter !== "all" ? base.eq("category", filter as PhotoCategory) : base;
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Photo[];
    },
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    let ok = 0,
      fail = 0;
    for (const file of files) {
      let toUpload: Blob = file;
      let ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const isHeic = isHeicSource(file.name, file.type);
      if (isHeic) {
        try {
          toUpload = await convertHeicToJpeg(file);
          ext = "jpg";
        } catch (err) {
          console.error("HEIC conversion failed", err);
          fail++;
          continue;
        }
      }
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("travel-photos").upload(path, toUpload, {
        upsert: false,
        contentType: isHeic ? "image/jpeg" : file.type || undefined,
      });
      if (upErr) {
        fail++;
        continue;
      }
      const {
        data: { publicUrl },
      } = supabase.storage.from("travel-photos").getPublicUrl(path);
      const { error: insErr } = await supabase.from("photos").insert({
        user_id: user.id,
        storage_path: path,
        url: publicUrl,
        category: "other",
        caption: uploadCaption.trim() || null,
        trip_id: uploadTripId !== "none" ? uploadTripId : null,
        city_id: uploadCityId !== "none" ? uploadCityId : null,
        visibility: uploadVisibility,
        lat:
          uploadCityId !== "none"
            ? (cities?.find((c) => c.id === uploadCityId)?.lat ?? null)
            : null,
        lng:
          uploadCityId !== "none"
            ? (cities?.find((c) => c.id === uploadCityId)?.lng ?? null)
            : null,
      });
      if (insErr) fail++;
      else ok++;
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    setUploadCaption("");
    if (ok) toast.success(`${ok} foto${ok > 1 ? "s" : ""} subida${ok > 1 ? "s" : ""}`);
    if (fail) toast.error(`${fail} fallos`);
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  const openLightbox = (p: Photo) => {
    setLightbox(p);
    setEditingCaption(p.caption ?? "");
    setEditingTripId(p.trip_id ?? "none");
    setEditingCityId(p.city_id ?? "none");
    setEditingLocation(p.lat != null && p.lng != null ? `${p.lat}, ${p.lng}` : "");
    setEditingVisibility(p.visibility ?? "private");
  };

  const savePhoto = async () => {
    if (!lightbox) return;
    setSaving(true);
    let lat: number | null = null;
    let lng: number | null = null;
    const loc = editingLocation.trim();
    if (loc) {
      const m = loc.split(",").map((s) => parseFloat(s.trim()));
      if (m.length === 2 && !isNaN(m[0]) && !isNaN(m[1])) {
        lat = m[0];
        lng = m[1];
      }
    }
    if (lat == null && editingCityId !== "none") {
      const c = cities?.find((x) => x.id === editingCityId);
      lat = c?.lat ?? null;
      lng = c?.lng ?? null;
    }
    const update = {
      caption: editingCaption.trim() || null,
      trip_id: editingTripId !== "none" ? editingTripId : null,
      city_id: editingCityId !== "none" ? editingCityId : null,
      lat,
      lng,
      visibility: editingVisibility,
    };
    const { error } = await supabase.from("photos").update(update).eq("id", lightbox.id);
    setSaving(false);
    if (error) {
      toast.error("No se pudo guardar");
      return;
    }
    toast.success("Foto actualizada");
    setLightbox({ ...lightbox, ...update });
    qc.invalidateQueries({ queryKey: ["photos"] });
  };

  const persistConvertedHeic = async (photo: Photo, jpegBlob: Blob) => {
    if (!photo?.id || !photo?.storage_path || persistedHeicPhotos.has(photo.id)) return;
    persistedHeicPhotos.add(photo.id);
    const jpegPath = photo.storage_path.replace(/\.(heic|heif)$/i, ".jpg");
    if (jpegPath === photo.storage_path) return;
    const { error: uploadError } = await supabase.storage
      .from("travel-photos")
      .upload(jpegPath, jpegBlob, {
        upsert: true,
        contentType: "image/jpeg",
      });
    if (uploadError) {
      persistedHeicPhotos.delete(photo.id);
      return;
    }
    const {
      data: { publicUrl },
    } = supabase.storage.from("travel-photos").getPublicUrl(jpegPath);
    const { error: updateError } = await supabase
      .from("photos")
      .update({ storage_path: jpegPath, url: publicUrl })
      .eq("id", photo.id);
    if (updateError) {
      persistedHeicPhotos.delete(photo.id);
      return;
    }
    setLightbox((current) =>
      current?.id === photo.id ? { ...current, storage_path: jpegPath, url: publicUrl } : current,
    );
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Memorias</p>
          <h1 className="mt-2 font-display text-4xl font-bold">Galería</h1>
        </div>
        <div className="flex items-center gap-3">
          <Input
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="Pie de foto (opcional)"
            className="w-48"
          />
          <Select value={uploadTripId} onValueChange={setUploadTripId}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Viaje" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin viaje</SelectItem>
              {trips?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={uploadVisibility} onValueChange={(v) => setUploadVisibility(v as Visibility)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">Privada</SelectItem>
              <SelectItem value="public">Pública</SelectItem>
            </SelectContent>
          </Select>
          <Select value={uploadCityId} onValueChange={setUploadCityId}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Ciudad" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin ciudad</SelectItem>
              {cities?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,.heic,.heif,image/heic,image/heif"
            className="hidden"
            onChange={handleUpload}
          />
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="shadow-warm"
          >
            <Upload className="h-4 w-4" /> {uploading ? "Subiendo…" : "Subir fotos"}
          </Button>
        </div>
      </div>

      {photos && photos.length > 0 ? (
        <div className="columns-1 gap-4 sm:columns-2 md:columns-3 lg:columns-4 [&>*]:mb-4">
          {photos.map((p) => {
            const trip = trips?.find((t) => t.id === p.trip_id);
            const city = cities?.find((c) => c.id === p.city_id);
            return (
              <button
                key={p.id}
                onClick={() => openLightbox(p)}
                className="group block w-full overflow-hidden rounded-xl bg-secondary shadow-soft break-inside-avoid"
              >
                <HeicImage
                  storagePath={p.storage_path}
                  alt={p.caption ?? ""}
                  className="block w-full h-auto transition-transform group-hover:scale-[1.02]"
                  onConverted={(blob: Blob) => persistConvertedHeic(p, blob)}
                />
                {(p.caption || trip || city) && (
                  <div className="p-3 text-left text-sm">
                    {p.caption && <p className="line-clamp-2">{p.caption}</p>}
                    {(trip || city) && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[city?.name, trip?.name].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Camera className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">
            Sube tus primeras fotografías para empezar tu galería.
          </p>
        </div>
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6"
          onClick={() => setLightbox(null)}
        >
          <button
            className="absolute right-6 top-6 rounded-full bg-white/10 p-2 text-cream hover:bg-white/20"
            onClick={() => setLightbox(null)}
          >
            <X />
          </button>
          <div
            className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <HeicImage
              storagePath={lightbox.storage_path}
              alt={lightbox.caption ?? ""}
              className="mx-auto max-h-[65vh] w-auto max-w-full rounded-lg object-contain"
              onConverted={(blob: Blob) => persistConvertedHeic(lightbox, blob)}
            />
            <div className="grid gap-3 rounded-xl bg-white/5 p-4 md:grid-cols-2">
              <Textarea
                value={editingCaption}
                onChange={(e) => setEditingCaption(e.target.value)}
                placeholder="Añade un pie de foto…"
                rows={2}
                className="md:col-span-2 bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
              />
              <Select value={editingTripId} onValueChange={setEditingTripId}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue placeholder="Viaje" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin viaje</SelectItem>
                  {trips?.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={editingCityId} onValueChange={setEditingCityId}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue placeholder="Ciudad" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin ciudad</SelectItem>
                  {cities?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.country ? `, ${c.country}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="md:col-span-2 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-cream/60" />
                <Input
                  value={editingLocation}
                  onChange={(e) => setEditingLocation(e.target.value)}
                  placeholder="Ubicación: lat, lng (opcional, sobrescribe la ciudad)"
                  className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
                />
              </div>
              <Select value={editingVisibility} onValueChange={(v) => setEditingVisibility(v as Visibility)}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Privada</SelectItem>
                  <SelectItem value="public">Pública</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShareOpen(true)}
                  className="border-white/20 bg-white/10 text-cream hover:bg-white/20"
                >
                  <Share2 className="h-4 w-4" /> Compartir
                </Button>
                <Button size="sm" onClick={savePhoto} disabled={saving}>
                  {saving ? "Guardando…" : "Guardar cambios"}
                </Button>
              </div>
              <p className="md:col-span-2 flex items-center gap-1 text-xs text-cream/70">
                {editingVisibility === "public" ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                {editingVisibility === "public"
                  ? "Visible para cualquier visitante."
                  : "Solo tú y los usuarios con acceso pueden verla."}
              </p>
            </div>
          </div>
        </div>
      )}
      {lightbox && (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          resourceType="photo"
          resourceId={lightbox.id}
          ownerUserId={lightbox.user_id}
        />
      )}
    </div>
  );
}
