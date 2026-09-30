import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";

type PlaceMediaPreviewProps = {
  placeId: string;
  showPhotos: boolean;
  showPosts: boolean;
  publicOnly?: boolean;
};

function newestFirst(a: any, b: any) {
  const favoriteDiff = Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite));
  if (favoriteDiff) return favoriteDiff;
  return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
}

export function PlaceMediaPreview({ placeId, showPhotos, showPosts, publicOnly = false }: PlaceMediaPreviewProps) {
  const { data } = useQuery({
    queryKey: ["place-media-preview", placeId, publicOnly],
    enabled: showPhotos || showPosts,
    queryFn: async () => {
      const [photosResult, postsResult] = await Promise.all([
        showPhotos
          ? supabase.from("photos").select("id,storage_path,caption,is_favorite,created_at,visibility").eq("site_type", "place").eq("site_id", placeId)
          : Promise.resolve({ data: [], error: null }),
        showPosts
          ? supabase.from("instagram_embeds").select("id,url,caption,is_favorite,created_at,visibility").eq("site_type", "place").eq("site_id", placeId)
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

  if (!selected) return null;

  return (
    <div className="mb-4 overflow-hidden rounded-lg border border-border bg-secondary">
      {selected.kind === "photo" ? (
        <HeicImage storagePath={selected.item.storage_path} alt={selected.item.caption ?? "Fotografía del lugar"} className="h-48 w-full object-cover" />
      ) : (
        <iframe
          src={`${String(selected.item.url).replace(/\/$/, "")}/embed`}
          title={selected.item.caption ?? "Post de Instagram del lugar"}
          loading="lazy"
          scrolling="no"
          className="h-72 w-full border-0 bg-white"
        />
      )}
    </div>
  );
}
