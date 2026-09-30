import { supabase } from "@/integrations/supabase/client";

type CopyTable = "cities" | "trips" | "places";

/**
 * Returns the current element and every known source ancestor.
 * This keeps media visible when a user copies an element that was copied
 * previously instead of stopping at the intermediate copy.
 */
export async function resolveCopiedIds(table: CopyTable, id: string, sourceColumn: string) {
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
    current = typeof data[sourceColumn] === "string" ? data[sourceColumn] as string : null;
  }

  return ids;
}
