import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { HeicImage } from "@/components/HeicImage";

import {
  Camera,
  Search,
} from "lucide-react";

import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/explore/gallery")({
  head: () => ({
    meta: [{ title: "Galería pública · Atlas" }],
  }),
  ssr: false,
  component: PublicGalleryPage,
});

function PublicGalleryPage() {
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"city" | "country">("country");

  const { data: photos, isLoading } = useQuery({
    queryKey: ["public-photos", query],
    queryFn: async () => {
      let request = supabase
        .from("photos")
        .select(`
          id,
          storage_path,
          caption,
          category,
          site_name,
          city_name,
          country
        `)
        .eq("visibility", "public");

      const q = query.trim();

      if (q) {
        request = request.or(
          `caption.ilike.%${q}%,
           site_name.ilike.%${q}%,
           city_name.ilike.%${q}%,
           country.ilike.%${q}%`
            .replace(/\s+/g, "")
        );
      }

      const { data, error } = await request
        .order("created_at", { ascending: false })
        if (!q) {
          request = request.limit(200);
        } else {
          request = request.limit(1000);
        }

      if (error) throw error;

      return data ?? [];
    },
  });

  const visiblePhotos = useMemo(() => {
    let out = [...(photos ?? [])];
    
    return out.slice().sort((a: any, b: any) => {
      if (sortBy === "city") {
        return (
          (a.city_name ?? "").localeCompare(
            b.city_name ?? "",
            "es",
            { sensitivity: "base" }
          ) ||

          (a.country ?? "").localeCompare(
            b.country ?? "",
            "es",
            { sensitivity: "base" }
          ) ||

          (a.site_name ?? "").localeCompare(
            b.site_name ?? "",
            "es",
            { sensitivity: "base" }
          )
        );
      }

      return (
        (a.country ?? "").localeCompare(
          b.country ?? "",
          "es",
          { sensitivity: "base" }
        ) ||

        (a.city_name ?? "").localeCompare(
          b.city_name ?? "",
          "es",
          { sensitivity: "base" }
        ) ||

        (a.site_name ?? "").localeCompare(
          b.site_name ?? "",
          "es",
          { sensitivity: "base" }
        )
      );
    });
  }, [photos, sortBy]);
  
  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />

        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
            Explora
          </p>

          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
            Galería pública
          </h1>

          <p className="mt-3 max-w-2xl text-cream/75">
            Fotografías compartidas por nuestros viajeros.
          </p>
        </div>
      </div>

      <main className="container mx-auto px-6 py-12">

        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-center">

          <div className="relative min-w-0 flex-1">

            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por descripción, sitio, ciudad o país..."
              className="pl-9"
            />

          </div>

          <Select
            value={sortBy}
            onValueChange={(v) =>
              setSortBy(v as "city" | "country")
            }
          >
            <SelectTrigger className="sm:w-56">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>

              <SelectItem value="country">
                Ordenar por país
              </SelectItem>

              <SelectItem value="city">
                Ordenar por ciudad
              </SelectItem>

            </SelectContent>

          </Select>
          
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">
            Cargando…
          </p>
        ) : visiblePhotos.length > 0 ? (
          <div className="columns-1 gap-4 sm:columns-2 md:columns-3 lg:columns-4 [&>*]:mb-4">

            {visiblePhotos.map((p: any) => {
              const meta = [
                p.site_name,
                p.city_name,
                p.country,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div
                  key={p.id}
                  className="relative block w-full overflow-hidden rounded-xl bg-secondary shadow-soft break-inside-avoid"
                >
                  <HeicImage
                    storagePath={p.storage_path}
                    alt={p.caption ?? ""}
                    className="block w-full h-auto"
                  />

                  {(p.caption || meta) && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent p-2 text-cream">
                      {p.caption && (
                        <p className="line-clamp-2 text-[11px] leading-tight">
                          {p.caption}
                        </p>
                      )}

                      {meta && (
                        <p className="mt-0.5 line-clamp-1 text-[10px] text-cream/75">
                          {meta}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">

            <Camera className="mx-auto h-10 w-10 text-muted-foreground" />

            <p className="mt-4 text-muted-foreground">
              No se han encontrado fotografías que coincidan con tu búsqueda.
            </p>

            <Link
              to="/login"
              search={{ mode: "signup" }}
              className="mt-4 inline-block text-sm font-medium text-primary underline"
            >
              Sube la primera
            </Link>

          </div>
        )}
      </main>
    </div>
  );
}
