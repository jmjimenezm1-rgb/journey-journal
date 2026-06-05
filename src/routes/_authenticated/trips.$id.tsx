import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Calendar, Wallet, MapPin, Trash2, Plane, Share2, Lock, Globe } from "lucide-react";
import { toast } from "sonner";
import { HeicImage } from "@/components/HeicImage";
import { ShareDialog } from "@/components/ShareDialog";
import { TripCitiesManager } from "@/components/TripCitiesManager";
import { useState } from "react";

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

  const { data: currentUserId } = useQuery({
    queryKey: ["current-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const { data: trip, isLoading } = useQuery({
    queryKey: ["trip", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("trips").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: photos } = useQuery({
    queryKey: ["trip-photos", id],
    queryFn: async () => {
      const { data } = await supabase.from("photos").select("*").eq("trip_id", id).order("created_at", { ascending: false }).limit(12);
      return data ?? [];
    },
  });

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

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!trip) return <p>No encontrado. <Link to="/trips" className="text-primary">Volver</Link></p>;

  return (
    <div className="space-y-8">
      <Link to="/trips" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Volver a viajes
      </Link>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
        <div className="relative aspect-[21/9] bg-gradient-to-br from-secondary to-clay">
          {trip.cover_url ? (
            <img src={trip.cover_url} alt={trip.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-primary"><Plane className="h-16 w-16" /></div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
          <div className="absolute bottom-0 left-0 p-8">
            <span className="rounded-full bg-cream/90 px-3 py-1 text-xs font-medium text-ink">{STATUS_LABEL[trip.status]}</span>
            <h1 className="mt-3 font-display text-4xl font-bold text-cream md:text-5xl">{trip.name}</h1>
            {trip.countries?.length > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-cream/90"><MapPin className="h-4 w-4" />{trip.countries.join(" · ")}</p>
            )}
          </div>
        </div>
        <div className="grid gap-6 p-8 md:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Fechas</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium"><Calendar className="h-4 w-4" />{trip.start_date ? new Date(trip.start_date).toLocaleDateString() : "—"} {trip.end_date ? `→ ${new Date(trip.end_date).toLocaleDateString()}` : ""}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Presupuesto</p>
            <p className="mt-1 flex items-center gap-1.5 font-medium"><Wallet className="h-4 w-4" />{trip.budget ? `${trip.budget} €` : "—"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Etiquetas</p>
            <p className="mt-1 font-medium">{trip.tags?.length ? trip.tags.join(", ") : "—"}</p>
          </div>
        </div>
        {trip.description && (
          <div className="border-t border-border px-8 py-6">
            <p className="leading-relaxed text-foreground/90">{trip.description}</p>
          </div>
        )}
      </div>

      <TripCitiesManager tripId={id} canEdit={currentUserId === trip.user_id} />

      <section>
        <h2 className="mb-4 font-display text-2xl font-semibold">Fotografías del viaje</h2>
        {photos && photos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            {photos.map((p: any) => (
              <div key={p.id} className="aspect-square overflow-hidden rounded-lg bg-secondary">
                <HeicImage storagePath={p.storage_path} alt={p.caption ?? ""} className="h-full w-full object-cover" />
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay fotografías. <Link to="/gallery" className="text-primary hover:underline">Sube algunas →</Link></p>
        )}
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={toggleVisibility}>
          {trip.visibility === "public" ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          {trip.visibility === "public" ? "Público" : "Privado"}
        </Button>
        <Button variant="outline" onClick={() => setShareOpen(true)}>
          <Share2 className="h-4 w-4" /> Compartir acceso
        </Button>
        <Button variant="outline" onClick={handleDelete} className="text-destructive hover:bg-destructive/10">
          <Trash2 className="h-4 w-4" /> Eliminar viaje
        </Button>
      </div>
      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        resourceType="trip"
        resourceId={id}
        ownerUserId={trip.user_id}
      />
    </div>
  );
}