import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, Camera, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/gallery")({
  head: () => ({ meta: [{ title: "Galería · Atlas" }] }),
  component: GalleryPage,
});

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
  const [lightbox, setLightbox] = useState<any | null>(null);

  const { data: photos } = useQuery({
    queryKey: ["photos", filter],
    queryFn: async () => {
      const base = supabase.from("photos").select("*, trips(name), cities(name)").order("created_at", { ascending: false });
      const q = filter !== "all" ? base.eq("category", filter as any) : base;
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    let ok = 0, fail = 0;
    for (const file of files) {
      const ext = file.name.split(".").pop();
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("travel-photos").upload(path, file, { upsert: false });
      if (upErr) { fail++; continue; }
      const { data: { publicUrl } } = supabase.storage.from("travel-photos").getPublicUrl(path);
      const { error: insErr } = await supabase.from("photos").insert({
        user_id: user.id, storage_path: path, url: publicUrl, category: "other",
      });
      if (insErr) fail++; else ok++;
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    if (ok) toast.success(`${ok} foto${ok > 1 ? "s" : ""} subida${ok > 1 ? "s" : ""}`);
    if (fail) toast.error(`${fail} fallos`);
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
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <input ref={fileRef} type="file" multiple accept="image/*" className="hidden" onChange={handleUpload} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} className="shadow-warm">
            <Upload className="h-4 w-4" /> {uploading ? "Subiendo…" : "Subir fotos"}
          </Button>
        </div>
      </div>

      {photos && photos.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {photos.map((p: any) => (
            <button key={p.id} onClick={() => setLightbox(p)} className="group relative aspect-square overflow-hidden rounded-xl bg-secondary shadow-soft">
              <img src={p.url} alt={p.caption ?? ""} className="h-full w-full object-cover transition-transform group-hover:scale-105" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Camera className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">Sube tus primeras fotografías para empezar tu galería.</p>
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6" onClick={() => setLightbox(null)}>
          <button className="absolute right-6 top-6 rounded-full bg-white/10 p-2 text-cream hover:bg-white/20" onClick={() => setLightbox(null)}><X /></button>
          <img src={lightbox.url} alt={lightbox.caption ?? ""} className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}