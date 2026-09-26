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
  const [showOnWeb, setShowOnWeb] = useState(true);
  const [showOnMobile, setShowOnMobile] = useState(true);
  const [buttonPulse, setButtonPulse] = useState(false);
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
      const { data, error } = await supabase.from("trips").select("id,name,status,created_at,user_id").order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      return { trips: data ?? [] };
    },
  });

  const { data: allUsers } = useQuery({
    queryKey: ["admin-all-users"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("access_requests")
        .select("id,user_id,display_name,email,status,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return [...(data ?? [])].sort((a, b) => {
        const rank = (status: string) => status === "pending" ? 0 : status === "approved" ? 1 : 2;
        return rank(a.status) - rank(b.status) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    },
  });

  const { data: homeMedia } = useQuery({
    queryKey: ["admin-home-media"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,show_on_home,display_target,button_pulse,created_at")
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
    if (!showOnWeb && !showOnMobile) {
      toast.error("Selecciona al menos Web o Móvil.");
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

      const { error: insertError } = await supabase.from("home_media").insert({
        storage_path: storagePath,
        media_type: mediaFile.type.startsWith("video/") ? "video" : "image",
        show_on_home: showOnHome,
        display_target: showOnWeb && showOnMobile ? "both" : showOnWeb ? "web" : "mobile",
        button_pulse: buttonPulse,
        created_by: user.id,
      });
      if (insertError) throw insertError;

      setMediaFile(null);
      setShowOnHome(false);
      setShowOnWeb(true);
      setShowOnMobile(true);
      setButtonPulse(false);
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
    const activeOthers = (homeMedia ?? []).filter((media) => media.show_on_home && media.id !== id);
    const current = (homeMedia ?? []).find((media) => media.id === id);
    if (current?.show_on_home && activeOthers.some((media) => media.display_target === "both" || target === "both" || media.display_target === target)) {
      toast.error("Ya existe otro contenido activo para ese canal.");
      return;
    }
    const { error } = await supabase.from("home_media").update({ display_target: target }).eq("id", id);
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
  };

  const setHomeMediaPulse = async (id: string, enabled: boolean) => {
    const { error } = await supabase.from("home_media").update({ button_pulse: enabled }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
    }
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
    const media = (homeMedia ?? []).find((item) => item.id === id);
    if (visible && media) {
      const activeOthers = (homeMedia ?? []).filter((item) => item.show_on_home && item.id !== id);
      if (activeOthers.length >= 2 || activeOthers.some((item) => item.display_target === "both" || media.display_target === "both" || item.display_target === media.display_target)) {
        toast.error("Solo puedes tener un contenido por canal: uno web y uno móvil.");
        return;
      }
    }
    if (visible && media) {
      const { error } = await supabase.from("home_media").update({ show_on_home: true }).eq("id", id);
      if (error) toast.error(error.message);
      else queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      return;
    }
    const { error } = await supabase.from("home_media").update({ show_on_home: false }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
    }
  };

  const toggleUserAuthorization = async (request: { id: string; status: string }) => {
    const approved = request.status !== "approved";
    const { error } = await supabase.rpc("review_access_request", {
      _request_id: request.id,
      _decision: approved ? "approved" : "rejected",
      _role: approved ? "collaborator" : null,
    });
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-all-users"] });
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
          <h2 className="mb-4 font-display text-xl font-semibold">Todos los usuarios</h2>
          <ul className="divide-y divide-border text-sm">
            {(allUsers ?? []).map((user) => (
              <li key={user.id} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0 truncate font-medium">{user.display_name ?? user.email ?? "-"}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {new Date(user.created_at).toLocaleDateString()}
                  <button type="button" onClick={() => toggleUserAuthorization(user)} className={user.status === "approved" ? "rounded-full bg-green-100 px-2 py-1 font-medium text-green-700" : "rounded-full bg-red-100 px-2 py-1 font-medium text-red-700"}>
                    {user.status === "approved" ? "Autorizado" : "No autorizado"}
                  </button>
                </span>
              </li>
            ))}
            {(!allUsers || allUsers.length === 0) && <li className="py-2 text-muted-foreground">-</li>}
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
          <fieldset className="flex flex-wrap items-center gap-3 pb-2 text-sm">
            <legend className="mr-1">Canales</legend>
            <label className="flex items-center gap-2"><input type="checkbox" checked={showOnWeb} onChange={(event) => setShowOnWeb(event.target.checked)} /> Web</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={showOnMobile} onChange={(event) => setShowOnMobile(event.target.checked)} /> Móvil</label>
          </fieldset>
          <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={buttonPulse} onChange={(event) => setButtonPulse(event.target.checked)} /> Efecto rojo en “Que te espera”</label>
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
                  <span className="flex items-center gap-2">
                    Canales
                    <label className="flex items-center gap-1"><input type="checkbox" checked={media.display_target === "web" || media.display_target === "both"} onChange={(event) => setHomeMediaTarget(media.id, event.target.checked ? (media.display_target === "mobile" ? "both" : "web") : media.display_target === "both" ? "mobile" : "mobile")} /> Web</label>
                    <label className="flex items-center gap-1"><input type="checkbox" checked={media.display_target === "mobile" || media.display_target === "both"} onChange={(event) => setHomeMediaTarget(media.id, event.target.checked ? (media.display_target === "web" ? "both" : "mobile") : media.display_target === "both" ? "web" : "web")} /> Móvil</label>
                  </span>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(media.button_pulse)} onChange={(event) => setHomeMediaPulse(media.id, event.target.checked)} /> Efecto</label>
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
