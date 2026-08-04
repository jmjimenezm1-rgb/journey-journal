import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Mapa trip_id -> storage_path de la foto marcada como portada (favorita). */
export function useTripCovers() {
  return useQuery({
    queryKey: ["trip-covers"],
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("trip_id,storage_path")
        .eq("is_favorite", true)
        .not("trip_id", "is", null);
      const map: Record<string, string> = {};
      for (const r of (data ?? []) as any[]) if (r.trip_id && !map[r.trip_id]) map[r.trip_id] = r.storage_path;
      return map;
    },
  });
}

/** Mapa city_id -> storage_path de la foto marcada como portada. */
export function useCityCovers() {
  return useQuery({
    queryKey: ["city-covers"],
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("city_id,storage_path")
        .eq("is_cover", true)
        .not("city_id", "is", null);
      const map: Record<string, string> = {};
      for (const r of (data ?? []) as any[]) if (r.city_id && !map[r.city_id]) map[r.city_id] = r.storage_path;
      return map;
    },
  });
}
