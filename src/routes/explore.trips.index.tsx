import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { Plane, MapPin } from "lucide-react";
import { groupByRelevance } from "@/lib/relevance";
import { HeicImage } from "@/components/HeicImage";
import { useTripCovers } from "@/lib/covers";

export const Route = createFileRoute("/explore/trips/")({
  head: () => ({ meta: [{ title: "Viajes públicos · Atlas" }] }),
  ssr: false,
  component: PublicTripsPage,
});

const STATUS_LABEL: Record<string, string> = { planned: "Planificado", ongoing: "En curso", finished: "Finalizado" };
const STATUS_COLOR: Record<string, string> = {
  planned: "bg-secondary text-secondary-foreground",
  ongoing: "bg-accent text-accent-foreground",
  finished: "bg-primary text-primary-foreground",
};

function PublicTripsPage() {
  const { data: trips, isLoading } = useQuery({
    queryKey: ["public-trips"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("*")
        .eq("visibility", "public")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: covers } = useTripCovers();

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />
        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">Viajes públicos</h1>
          <p className="mt-3 max-w-2xl text-cream/75">Diarios de viaje compartidos por nuestra comunidad.</p>
        </div>
      </div>
      <main className="container mx-auto px-6 py-12">
        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : trips && trips.length > 0 ? (
          <div className="space-y-12">
            {groupByRelevance(trips as any[]).map((group) => (
              <section key={group.key}>
                <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">{group.label}</h2>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((t: any) => (
                    <Link key={t.id} to="/explore/trips/$id" params={{ id: t.id }} className="group overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-1 hover:shadow-warm">
                      <div className="aspect-[16/10] overflow-hidden bg-secondary">
                        {covers?.[t.id] ? (
                          <HeicImage storagePath={covers[t.id]!} alt={t.name} className="h-full w-full object-cover" />
                        ) : t.cover_url ? (
                          <img src={t.cover_url} alt={t.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-secondary to-clay text-primary"><Plane className="h-10 w-10" /></div>
                        )}
                      </div>
                      <div className="p-5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLOR[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                          {t.start_date && <span className="text-xs text-muted-foreground">{new Date(t.start_date).getFullYear()}</span>}
                        </div>
                        <h3 className="mt-3 font-display text-xl font-semibold">{t.name}</h3>
                        {t.countries?.length > 0 && (
                          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{t.countries.join(" · ")}</p>
                        )}
                        {t.description && <p className="mt-3 text-sm text-foreground/75 line-clamp-3">{t.description}</p>}
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">
            <Plane className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">Aún no hay viajes públicos.</p>
            <Link to="/login" search={{ mode: "signup" }} className="mt-4 inline-block text-sm font-medium text-primary underline">Crea el primero</Link>
          </div>
        )}
      </main>
    </div>
  );
}