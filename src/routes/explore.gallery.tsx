import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { HeicImage } from "@/components/HeicImage";
import { Camera } from "lucide-react";

export const Route = createFileRoute("/explore/gallery")({
  head: () => ({ meta: [{ title: "Galería pública · Atlas" }] }),
  ssr: false,
  component: PublicGalleryPage,
});

function PublicGalleryPage() {
  const { data: photos, isLoading } = useQuery({
    queryKey: ["public-photos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("photos")
        .select("id,storage_path,caption,category")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />
        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">Galería pública</h1>
          <p className="mt-3 max-w-2xl text-cream/75">Fotografías compartidas por nuestros viajeros.</p>
        </div>
      </div>
      <main className="container mx-auto px-6 py-12">
        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : photos && photos.length > 0 ? (
          <div className="columns-1 gap-4 sm:columns-2 md:columns-3 lg:columns-4 [&>*]:mb-4">
            {photos.map((p: any) => (
              <div key={p.id} className="block w-full overflow-hidden rounded-xl bg-secondary shadow-soft break-inside-avoid">
                <HeicImage storagePath={p.storage_path} alt={p.caption ?? ""} className="block w-full h-auto" />
                {p.caption && <p className="p-3 text-sm line-clamp-2">{p.caption}</p>}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">
            <Camera className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-4 text-muted-foreground">Aún no hay fotografías públicas.</p>
            <Link to="/login" search={{ mode: "signup" }} className="mt-4 inline-block text-sm font-medium text-primary underline">Sube la primera</Link>
          </div>
        )}
      </main>
    </div>
  );
}