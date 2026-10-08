import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { resolveCopiedIds } from "@/lib/copied-media";

type PlaceMediaPreviewProps = {
  placeId: string;
  sourcePlaceId?: string | null;
  siteType?: "place" | "restaurant" | "hotel";
  showPhotos: boolean;
  showPosts: boolean;
  publicOnly?: boolean;
};

function newestFirst(a: any, b: any) {
  const favoriteDiff = Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite));
  if (favoriteDiff) return favoriteDiff;
  return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
}

export function PlaceMediaPreview({ placeId, sourcePlaceId, siteType = "place", showPhotos, showPosts, publicOnly = false }: PlaceMediaPreviewProps) {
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
    queryKey: ["place-media-preview", siteType, placeId, sourcePlaceId, publicOnly],
    enabled: (showPhotos || showPosts) && isVisible,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const sourceIds = siteType === "place"
        ? await resolveCopiedIds("places", placeId, "copied_from_place_id")
        : [placeId];
      if (siteType === "place" && sourcePlaceId && !sourceIds.includes(sourcePlaceId)) sourceIds.push(sourcePlaceId);
      let photosQuery = supabase.from("photos").select("id,storage_path,caption,is_favorite,created_at,visibility").eq("site_type", siteType).in("site_id", sourceIds).order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(12);
      let postsQuery = supabase.from("instagram_embeds").select("id,url,caption,is_favorite,created_at,visibility").eq("site_type", siteType).in("site_id", sourceIds).order("is_favorite", { ascending: false }).order("created_at", { ascending: false }).limit(12);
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

  const viewerItem = selected.kind === "photo"
    ? { id: selected.item.id, kind: "photo" as const, storage_path: selected.item.storage_path, caption: selected.item.caption }
    : { id: selected.item.id, kind: "instagram" as const, url: selected.item.url, caption: selected.item.caption };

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
          <iframe src={`${String(selected.item.url).replace(/\/$/, "")}/embed`} title={selected.item.caption ?? "Post de Instagram del lugar"} loading="lazy" scrolling="no" className="pointer-events-none h-72 w-full border-0 bg-white" />
        )}
      </button>

      <MediaViewerDialog items={[viewerItem]} selectedId={viewerItem.id} open={expanded} onOpenChange={setExpanded} />
    </div>
  );
}
