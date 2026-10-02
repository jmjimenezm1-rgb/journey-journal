import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { resolveCopiedIds } from "@/lib/copied-media";

type PlaceMediaPreviewProps = {
  placeId: string;
  sourcePlaceId?: string | null;
  showPhotos: boolean;
  showPosts: boolean;
  publicOnly?: boolean;
};

function newestFirst(a: any, b: any) {
  const favoriteDiff = Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite));
  if (favoriteDiff) return favoriteDiff;
  return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
}

export function PlaceMediaPreview({ placeId, sourcePlaceId, showPhotos, showPosts, publicOnly = false }: PlaceMediaPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = previewRef.current;
    if (!element || !(showPhotos || showPosts)) return;
    if (typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "300px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [showPhotos, showPosts]);
  const { data } = useQuery({
    queryKey: ["place-media-preview", placeId, sourcePlaceId, publicOnly],
    enabled: (showPhotos || showPosts) && isVisible,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const sourceIds = await resolveCopiedIds("places", placeId, "copied_from_place_id");
      if (sourcePlaceId && !sourceIds.includes(sourcePlaceId)) sourceIds.push(sourcePlaceId);
      let photosQuery = supabase.from("photos").select("id,storage_path,caption,is_favorite,created_at,visibility").eq("site_type", "place").in("site_id", sourceIds).order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(12);
      let postsQuery = supabase.from("instagram_embeds").select("id,url,caption,is_favorite,created_at,visibility").eq("site_type", "place").in("site_id", sourceIds).order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(12);
      if (publicOnly) {
        photosQuery = photosQuery.eq("visibility", "public");
        postsQuery = postsQuery.eq("visibility", "public");
      }
      const [photosResult, postsResult] = await Promise.all([
        showPhotos
          ? photosQuery
          : Promise.resolve({ data: [], error: null }),
        showPosts
          ? postsQuery
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (photosResult.error) throw photosResult.error;
      if (postsResult.error) throw postsResult.error;
      return {
        photos: ((photosResult.data ?? []) as any[]).filter((item) => !publicOnly || item.visibility === "public").sort(newestFirst),
        posts: ((postsResult.data ?? []) as any[]).filter((item) => !publicOnly || item.visibility === "public").sort(newestFirst),
      };
    },
  });

  const selected = useMemo(() => {
    const photo = showPhotos ? data?.photos?.[0] : undefined;
    if (photo) return { kind: "photo" as const, item: photo };
    const post = showPosts ? data?.posts?.[0] : undefined;
    return post ? { kind: "post" as const, item: post } : null;
  }, [data, showPhotos, showPosts]);

  if (!selected) return <div ref={previewRef} className="min-h-1" />;

  const postUrl = selected.kind === "post" ? `${String(selected.item.url).replace(/\/$/, "")}/embed` : "";

  return (
    <div ref={previewRef}>
      <button
        type="button"
        className="mb-4 block w-full overflow-hidden rounded-lg border border-border bg-secondary text-left transition hover:ring-2 hover:ring-primary/50 focus:outline-none focus:ring-2 focus:ring-ring"
        onClick={() => setExpanded(true)}
        aria-label="Ampliar contenido multimedia del lugar"
      >
        {selected.kind === "photo" ? (
          <HeicImage storagePath={selected.item.storage_path} alt={selected.item.caption ?? "Fotografia del lugar"} className="h-48 w-full object-cover" />
        ) : (
          <iframe src={postUrl} title={selected.item.caption ?? "Post de Instagram del lugar"} loading="lazy" scrolling="no" className="pointer-events-none h-72 w-full border-0 bg-white" />
        )}
      </button>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex h-[92vh] w-[96vw] max-w-6xl flex-col overflow-hidden p-2 sm:p-4">
          <DialogTitle className="sr-only">Contenido multimedia del lugar</DialogTitle>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-md bg-black/5">
            {selected.kind === "photo" ? (
              <HeicImage storagePath={selected.item.storage_path} alt={selected.item.caption ?? "Fotografia ampliada del lugar"} className="max-h-full max-w-full object-contain" />
            ) : (
              <iframe src={postUrl} title={selected.item.caption ?? "Post de Instagram ampliado"} loading="eager" scrolling="yes" className="h-full min-h-[520px] w-full border-0 bg-white" />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
