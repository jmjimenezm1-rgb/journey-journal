import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { prefetchPhotoUrls } from "@/lib/photo-url";

type TripCoverItem = { id: string; cover_url?: string | null; copied_from_trip_id?: string | null };
type CityCoverItem = { id: string; cover_url?: string | null; copied_from_city_id?: string | null };

async function fetchRowsByIds(table: "trips" | "cities", ids: string[], column: string) {
  const rows: any[] = [];
  for (let offset = 0; offset < ids.length; offset += 500) {
    const { data, error } = await supabase
      .from(table)
      .select(`id,${column}`)
      .in("id", ids.slice(offset, offset + 500));
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

async function fetchCoverMap(
  items: Array<{ id: string; cover_url?: string | null }>,
  table: "trips" | "cities",
  copiedColumn: "copied_from_trip_id" | "copied_from_city_id",
  mediaColumn: "trip_id" | "city_id",
  mediaFlag: "is_favorite" | "is_cover",
) {
  const missing = items.filter((item) => !item.cover_url).map((item) => item.id);
  if (!missing.length) return {} as Record<string, string>;

  const relations = new Map<string, string | null>();
  let pending = [...new Set(missing)];
  const seen = new Set<string>();
  while (pending.length) {
    const current = pending.filter((id) => !seen.has(id));
    if (!current.length) break;
    current.forEach((id) => seen.add(id));
    const rows = await fetchRowsByIds(table, current, copiedColumn);
    const next: string[] = [];
    for (const row of rows) {
      const parent = row[copiedColumn] ?? null;
      relations.set(row.id, parent);
      if (parent && !seen.has(parent)) next.push(parent);
    }
    pending = next;
  }

  const sourceIds = [...seen];
  const photoMap = new Map<string, string>();
  for (let offset = 0; offset < sourceIds.length; offset += 500) {
    const { data, error } = await supabase
      .from("photos")
      .select("trip_id,city_id,storage_path,created_at")
      .in(mediaColumn, sourceIds.slice(offset, offset + 500))
      .eq(mediaFlag, true)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw error;
    for (const photo of data ?? []) {
      const sourceId = photo[mediaColumn];
      if (sourceId && !photoMap.has(sourceId)) photoMap.set(sourceId, photo.storage_path);
    }
  }

  const result: Record<string, string> = {};
  for (const item of items) {
    if (item.cover_url) continue;
    let source: string | null = item.id;
    const visited = new Set<string>();
    while (source && !visited.has(source)) {
      visited.add(source);
      const cover = photoMap.get(source);
      if (cover) {
        result[item.id] = cover;
        break;
      }
      source = relations.get(source) ?? null;
    }
  }
  prefetchPhotoUrls(Object.values(result));
  return result;
}

/** Recupera portadas heredadas solo para los registros visibles sin cover_url. */
export function useTripCovers(items?: TripCoverItem[]) {
  const key = (items ?? [])
    .filter((item) => !item.cover_url)
    .map((item) => `${item.id}:${item.copied_from_trip_id ?? ""}`)
    .join("|");
  return useQuery({
    queryKey: ["trip-covers", key],
    enabled: items !== undefined && key.length > 0,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: () => fetchCoverMap(items ?? [], "trips", "copied_from_trip_id", "trip_id", "is_favorite"),
  });
}

/** Recupera portadas heredadas solo para los registros visibles sin cover_url. */
export function useCityCovers(items?: CityCoverItem[]) {
  const key = (items ?? [])
    .filter((item) => !item.cover_url)
    .map((item) => `${item.id}:${item.copied_from_city_id ?? ""}`)
    .join("|");
  return useQuery({
    queryKey: ["city-covers", key],
    enabled: items !== undefined && key.length > 0,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: () => fetchCoverMap(items ?? [], "cities", "copied_from_city_id", "city_id", "is_cover"),
  });
}
