import { supabase } from "@/integrations/supabase/client";

export type PlaceMediaSiteType = "place" | "restaurant" | "hotel";

type MediaRow = {
  id: string;
  storage_path?: string | null;
  url?: string | null;
  caption?: string | null;
  is_favorite?: boolean | null;
  created_at?: string | null;
  visibility?: string | null;
  site_id?: string | null;
};

export type PlaceMediaResult = {
  photos: MediaRow[];
  posts: MediaRow[];
};

type PendingRequest = {
  siteType: PlaceMediaSiteType;
  sourceIds: string[];
  publicOnly: boolean;
  showPhotos: boolean;
  showPosts: boolean;
  resolve: (result: PlaceMediaResult) => void;
  reject: (error: unknown) => void;
};

const pendingRequests: PendingRequest[] = [];
let flushScheduled = false;

function newestFirst(a: MediaRow, b: MediaRow) {
  const favoriteDiff = Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite));
  if (favoriteDiff) return favoriteDiff;
  return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
}

function groupKey(request: PendingRequest) {
  return `${request.siteType}:${request.publicOnly ? "public" : "all"}`;
}

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  Promise.resolve().then(() => void flushRequests());
}

async function flushRequests() {
  flushScheduled = false;
  const batch = pendingRequests.splice(0, pendingRequests.length);
  if (!batch.length) return;

  const groups = new Map<string, PendingRequest[]>();
  for (const request of batch) {
    const key = groupKey(request);
    const group = groups.get(key) ?? [];
    group.push(request);
    groups.set(key, group);
  }

  await Promise.all(
    Array.from(groups.values()).map(async (group) => {
      const first = group[0];
      const siteIds = Array.from(new Set(group.flatMap((request) => request.sourceIds)));
      const loadPhotos = group.some((request) => request.showPhotos);
      const loadPosts = group.some((request) => request.showPosts);

      try {
        const photosQuery = loadPhotos
          ? supabase
              .from("photos")
              .select("id,storage_path,caption,is_favorite,created_at,visibility,site_id")
              .eq("site_type", first.siteType)
              .in("site_id", siteIds)
              .order("is_favorite", { ascending: false })
              .order("created_at", { ascending: false })
          : null;
        const postsQuery = loadPosts
          ? supabase
              .from("instagram_embeds")
              .select("id,url,caption,is_favorite,created_at,visibility,site_id")
              .eq("site_type", first.siteType)
              .in("site_id", siteIds)
              .order("is_favorite", { ascending: false })
              .order("created_at", { ascending: false })
          : null;

        if (first.publicOnly) {
          photosQuery?.eq("visibility", "public");
          postsQuery?.eq("visibility", "public");
        }

        const [photosResult, postsResult] = await Promise.all([
          photosQuery ?? Promise.resolve({ data: [], error: null }),
          postsQuery ?? Promise.resolve({ data: [], error: null }),
        ]);
        if (photosResult.error) throw photosResult.error;
        if (postsResult.error) throw postsResult.error;

        const photos = (photosResult.data ?? []) as MediaRow[];
        const posts = (postsResult.data ?? []) as MediaRow[];
        for (const request of group) {
          const requestIds = new Set(request.sourceIds);
          request.resolve({
            photos: request.showPhotos
              ? photos
                  .filter((item) => requestIds.has(item.site_id ?? ""))
                  .sort(newestFirst)
                  .slice(0, 12)
              : [],
            posts: request.showPosts
              ? posts
                  .filter((item) => requestIds.has(item.site_id ?? ""))
                  .sort(newestFirst)
                  .slice(0, 12)
              : [],
          });
        }
      } catch (error) {
        for (const request of group) request.reject(error);
      }
    }),
  );
}

export function fetchPlaceMedia(request: {
  siteType: PlaceMediaSiteType;
  sourceIds: string[];
  publicOnly: boolean;
  showPhotos: boolean;
  showPosts: boolean;
}) {
  if (!request.sourceIds.length || (!request.showPhotos && !request.showPosts)) {
    return Promise.resolve({ photos: [], posts: [] } satisfies PlaceMediaResult);
  }

  return new Promise<PlaceMediaResult>((resolve, reject) => {
    pendingRequests.push({ ...request, resolve, reject });
    scheduleFlush();
  });
}
