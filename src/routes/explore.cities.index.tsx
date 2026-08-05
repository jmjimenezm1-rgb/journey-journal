import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { MapPin, Sun, Coins, Languages, Clock } from "lucide-react";
import { groupByRelevance } from "@/lib/relevance";
import { HeicImage } from "@/components/HeicImage";
import { useCityCovers } from "@/lib/covers";

export const Route = createFileRoute("/explore/cities/")({
  head: () => ({ meta: [{ title: "Ciudades públicas · Atlas" }] }),
  ssr: false,
  component: PublicCitiesPage,
});

function PublicCitiesPage() {
  const { data: cities, isLoading } = useQuery({
    queryKey: ["public-cities"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cities")
        .select("*")
        .eq("visibility", "public")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: covers } = useCityCovers();

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />
        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">Ciudades públicas</h1>
          <p className="mt-3 max-w-2xl text-cream/75">Fichas detalladas de ciudades compartidas por la comunidad.</p>
        </div>
      </div>
      <main className="container mx-auto px-6 py-12">
        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : cities && cities.length > 0 ? (
          <div className="space-y-12">
            {groupByRelevance(cities as any[]).map((group) => (
              <section key={group.key}>
                <h2 className="mb-4 font-display text-xl font-semibold text-foreground/80">{group.label}</h2>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((c: any) => (
                    <Link key={c.id} to="/explore/cities/$id" params={{ id: c.id }} className="block overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-warm">
                      {(covers?.[c.id] || c.cover_url) && (
                        <div className="aspect-[16/10] overflow-hidden bg-secondary">
                          {covers?.[c.id] ? (
                            <HeicImage storagePath={covers[c.id]!} alt={c.name} className="h-full w-full object-cover" />
                          ) : (
                            <img src={c.cover_url} alt={c.name} className="h-full w-full object-cover" />
                          )}
                        </div>
                      )}
                      <div className="p-6">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="font-display text-2xl font-semibold">{c.name}</h3>
                          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{c.country}</p>
                        </div>
                      </div>
                      {c.description && <p className="mt-3 text-sm text-foreground/80 line-clamp-3">{c.description}</p>}
                      <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                        {c.best_season && <span className="flex items-center gap-1"><Sun className="h-3 w-3" />{c.best_season}</span>}
                        {c.currency && <span className="flex items-center gap-1"><Coins className="h-3 w-3" />{c.currency}</span>}
                        {c.language && <span className="flex items-center gap-1"><Languages className="h-3 w-3" />{c.language}</span>}
                        {c.recommended_days && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{c.recommended_days} días</span>}
                      </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">
            <MapPin className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">Aún no hay ciudades públicas.</p>
            <Link to="/login" search={{ mode: "signup" }} className="mt-4 inline-block text-sm font-medium text-primary underline">Comparte la primera</Link>
          </div>
        )}
      </main>
    </div>
  );
}