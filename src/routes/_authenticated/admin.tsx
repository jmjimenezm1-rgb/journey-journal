import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Shield, Users, Plane, MapPin, Image as ImageIcon, Upload, Video, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin · Atlas" }] }),
  beforeLoad: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/dashboard" });
  },
  component: AdminPage,
});

function AdminPage() {
  const queryClient = useQueryClient();
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [showOnHome, setShowOnHome] = useState(false);
  const [displayTarget, setDisplayTarget] = useState<"web" | "mobile" | "both">("both");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const { data: stats } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const [profiles, trips, cities, photos] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("trips").select("*", { count: "exact", head: true }),
        supabase.from("cities").select("*", { count: "exact", head: true }),
        supabase.from("photos").select("*", { count: "exact", head: true }),
      ]);
      return {
        users: profiles.count ?? 0,
        trips: trips.count ?? 0,
        cities: cities.count ?? 0,
        photos: photos.count ?? 0,
      };
    },
  });

  const { data: recent } = useQuery({
    queryKey: ["admin-recent"],
    queryFn: async () => {
      const [trips, users] = await Promise.all([
        supabase.from("trips").select("id,name,status,created_at,user_id").order("created_at", { ascending: false }).limit(10),
        supabase.from("profiles").select("id,display_name,country,created_at").order("created_at", { ascending: false }).limit(10),
      ]);
      return { trips: trips.data ?? [], users: users.data ?? [] };
    },
  });

  const { data: homeMedia } = useQuery({
    queryKey: ["admin-home-media"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,show_on_home,display_target,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const uploadHomeMedia = async () => {
    if (!mediaFile) {
      toast.error("Selecciona primero una imagen o un vídeo.");
      return;
    }
    if (!mediaFile.type.startsWith("image/") && !mediaFile.type.startsWith("video/")) {
      toast.error("Solo se permiten imágenes o vídeos.");
      return;
    }
    if (mediaFile.size > 50 * 1024 * 1024) {
      toast.error("El archivo no puede superar los 50 MB.");
      return;
    }

    setUploadingMedia(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No hay una sesión activa.");

      const extension = mediaFile.name.split(".").pop()?.toLowerCase() || (mediaFile.type.startsWith("video/") ? "mp4" : "jpg");
      const storagePath = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("home-media").upload(storagePath, mediaFile, {
        contentType: mediaFile.type,
        upsert: false,
      });
      if (uploadError) throw uploadError;

      if (showOnHome) {
        const { error: hideError } = await supabase.from("home_media").update({ show_on_home: false }).eq("show_on_home", true);
        if (hideError) throw hideError;
      }

      const { error: insertError } = await supabase.from("home_media").insert({
        storage_path: storagePath,
        media_type: mediaFile.type.startsWith("video/") ? "video" : "image",
        show_on_home: showOnHome,
        display_target: displayTarget,
        created_by: user.id,
      });
      if (insertError) throw insertError;

      setMediaFile(null);
      setShowOnHome(false);
      setDisplayTarget("both");
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
      toast.success("Contenido guardado correctamente.");
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo guardar el contenido.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const setHomeMediaTarget = async (id: string, target: "web" | "mobile" | "both") => {
    const { error } = await supabase.from("home_media").update({ display_target: target }).eq("id", id);
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
  };

  const deleteHomeMedia = async (media: { id: string; storage_path: string }) => {
    if (!window.confirm("¿Borrar este contenido de la pantalla de inicio?")) return;
    const { error: rowError } = await supabase.from("home_media").delete().eq("id", media.id);
    if (rowError) {
      toast.error(rowError.message);
      return;
    }
    const { error: fileError } = await supabase.storage.from("home-media").remove([media.storage_path]);
    if (fileError) toast.warning("El registro se borró, pero no se pudo borrar el archivo almacenado.");
    else toast.success("Contenido borrado.");
    queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
    queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
  };

  const setHomeMediaVisibility = async (id: string, visible: boolean) => {
    if (visible) await supabase.from("home_media").update({ show_on_home: false }).eq("show_on_home", true);
    const { error } = await supabase.from("home_media").update({ show_on_home: visible }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
    }
  };

  const cards = [
    { label: "Usuarios", value: stats?.users ?? 0, icon: Users },
    { label: "Viajes", value: stats?.trips ?? 0, icon: Plane },
    { label: "Ciudades", value: stats?.cities ?? 0, icon: MapPin },
    { label: "Fotos", value: stats?.photos ?? 0, icon: ImageIcon },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-primary" />
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Administración</p>
          <h1 className="font-display text-4xl font-bold">Panel admin</h1>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {cards.map(c => (
          <div key={c.label} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <c.icon className="h-5 w-5 text-primary" />
            <p className="mt-3 font-display text-3xl font-bold">{c.value}</p>
            <p className="text-sm text-muted-foreground">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <h2 className="mb-4 font-display text-xl font-semibold">Últimos viajes</h2>
          <ul className="divide-y divide-border text-sm">
            {recent?.trips.map((t: any) => (
              <li key={t.id} className="flex justify-between py-2.5">
                <span className="font-medium">{t.name}</span>
                <span className="text-xs text-muted-foreground">{t.status} · {new Date(t.created_at).toLocaleDateString()}</span>
              </li>
            )) ?? <li className="py-2 text-muted-foreground">—</li>}
          </ul>
        </section>
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <h2 className="mb-4 font-display text-xl font-semibold">Últimos usuarios</h2>
          <ul className="divide-y divide-border text-sm">
            {recent?.users.map((u: any) => (
              <li key={u.id} className="flex justify-between py-2.5">
                <span className="font-medium">{u.display_name ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{u.country ?? ""} · {new Date(u.created_at).toLocaleDateString()}</span>
              </li>
            )) ?? <li className="py-2 text-muted-foreground">—</li>}
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex items-center gap-3">
          <ImageIcon className="h-5 w-5 text-primary" />
          <div>
            <h2 className="font-display text-xl font-semibold">Contenido de la pantalla de inicio</h2>
            <p className="text-sm text-muted-foreground">Carga una imagen o un vídeo y decide si se muestra al entrar en la aplicación.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
          <label className="flex-1 text-sm font-medium">
            Archivo
            <input
              type="file"
              accept="image/*,video/*"
              onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)}
              className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Imagen o vídeo de hasta 50 MB.</span>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={showOnHome} onChange={(event) => setShowOnHome(event.target.checked)} />
            Mostrar en Pantalla de inicio
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            Mostrar en
            <select value={displayTarget} onChange={(event) => setDisplayTarget(event.target.value as "web" | "mobile" | "both")} className="rounded-md border border-input bg-background px-2 py-1 text-sm">
              <option value="both">Web y móvil</option>
              <option value="web">Solo web</option>
              <option value="mobile">Solo móvil</option>
            </select>
          </label>
          <Button type="button" onClick={uploadHomeMedia} disabled={uploadingMedia || !mediaFile}>
            <Upload className="h-4 w-4" /> {uploadingMedia ? "Guardando…" : "Guardar contenido"}
          </Button>
        </div>

        {homeMedia && homeMedia.length > 0 && (
          <div className="mt-6 divide-y divide-border rounded-xl border border-border">
            {homeMedia.slice(0, 10).map((media) => (
              <div key={media.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  {media.media_type === "video" ? <Video className="h-4 w-4 shrink-0 text-primary" /> : <ImageIcon className="h-4 w-4 shrink-0 text-primary" />}
                  <span className="truncate">{new Date(media.created_at).toLocaleString()}</span>
                </span>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={media.show_on_home} onChange={(event) => setHomeMediaVisibility(media.id, event.target.checked)} />
                    Mostrar
                  </label>
                  <label className="flex items-center gap-2">
                    Destino
                    <select value={media.display_target ?? "both"} onChange={(event) => setHomeMediaTarget(media.id, event.target.value as "web" | "mobile" | "both")} className="rounded-md border border-input bg-background px-2 py-1">
                      <option value="both">Web y móvil</option>
                      <option value="web">Solo web</option>
                      <option value="mobile">Solo móvil</option>
                    </select>
                  </label>
                  <Button type="button" variant="ghost" size="icon" onClick={() => deleteHomeMedia(media)} aria-label="Borrar contenido" title="Borrar contenido">
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
