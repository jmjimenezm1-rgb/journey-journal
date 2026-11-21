import { supabase } from "@/integrations/supabase/client";

type CopyTable = "cities" | "trips" | "places";

const copiedIdsCache = new Map<string, { ids: string[]; expiresAt: number }>();
const copiedIdsInFlight = new Map<string, Promise<string[]>>();
const COPIED_IDS_TTL_MS = 5 * 60 * 1000;

/**
 * Returns the current element and every known source ancestor.
 * This keeps media visible when a user copies an element that was copied
 * previously instead of stopping at the intermediate copy.
 */
export async function resolveCopiedIds(table: CopyTable, id: string, sourceColumn: string) {
  const cacheKey = `${table}:${id}:${sourceColumn}`;
  const cached = copiedIdsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.ids;

  const pending = copiedIdsInFlight.get(cacheKey);
  if (pending) return pending;

  const request = resolveCopiedIdsUncached(table, id, sourceColumn)
    .then((ids) => {
      copiedIdsCache.set(cacheKey, { ids, expiresAt: Date.now() + COPIED_IDS_TTL_MS });
      return ids;
    })
    .finally(() => copiedIdsInFlight.delete(cacheKey));
  copiedIdsInFlight.set(cacheKey, request);
  return request;
}

async function resolveCopiedIdsUncached(table: CopyTable, id: string, sourceColumn: string) {
  const ids: string[] = [];
  const visited = new Set<string>();
  let current: string | null = id;

  for (let depth = 0; current && depth < 12 && !visited.has(current); depth += 1) {
    visited.add(current);
    ids.push(current);
    const query = (supabase.from(table) as any)
      .select(`id,${sourceColumn}`)
      .eq("id", current)
      .maybeSingle();
    const result: { data: Record<string, unknown> | null; error: unknown } = await query;
    const { data: row, error } = result;
    const data: Record<string, unknown> | null = row ?? null;
    if (error || !data) break;
    current = typeof data[sourceColumn] === "string" ? (data[sourceColumn] as string) : null;
  }

  return ids;
}
