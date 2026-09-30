import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Mapa trip_id -> storage_path de la foto marcada como portada (favorita). */
export function useTripCovers() {
  return useQuery({
    queryKey: ["trip-covers"],
    queryFn: async () => {
      const [{ data: trips, error: tripsError }, { data: photos, error: photosError }] = await Promise.all([
        supabase.from("trips").select("id,copied_from_trip_id"),
        supabase
        .from("photos")
        .select("trip_id,storage_path")
        .eq("is_favorite", true)
        .not("trip_id", "is", null),
      ]);
      if (tripsError) throw tripsError;
      if (photosError) throw photosError;
      const photoMap: Record<string, string> = {};
      for (const r of (photos ?? []) as any[]) if (r.trip_id && !photoMap[r.trip_id]) photoMap[r.trip_id] = r.storage_path;
      const map: Record<string, string> = {};
      for (const trip of (trips ?? []) as any[]) {
        let sourceId: string | null = trip.id;
        const visited = new Set<string>();
        while (sourceId && !visited.has(sourceId)) {
          visited.add(sourceId);
          if (photoMap[sourceId]) {
            map[trip.id] = photoMap[sourceId];
            break;
          }
          const sourceTrip = (trips ?? []).find((item: any) => item.id === sourceId) as any;
          sourceId = sourceTrip?.copied_from_trip_id ?? null;
        }
      }
      return map;
    },
  });
}

/** Mapa city_id -> storage_path de la foto marcada como portada. */
export function useCityCovers() {
  return useQuery({
    queryKey: ["city-covers"],
    queryFn: async () => {
      const [{ data: cities, error: citiesError }, { data: photos, error: photosError }] = await Promise.all([
        supabase.from("cities").select("id,copied_from_city_id"),
        supabase
        .from("photos")
        .select("city_id,storage_path")
        .eq("is_cover", true)
        .not("city_id", "is", null),
      ]);
      if (citiesError) throw citiesError;
      if (photosError) throw photosError;
      const photoMap: Record<string, string> = {};
      for (const r of (photos ?? []) as any[]) if (r.city_id && !photoMap[r.city_id]) photoMap[r.city_id] = r.storage_path;
      const map: Record<string, string> = {};
      for (const city of (cities ?? []) as any[]) {
        let sourceId: string | null = city.id;
        const visited = new Set<string>();
        while (sourceId && !visited.has(sourceId)) {
          visited.add(sourceId);
          if (photoMap[sourceId]) {
            map[city.id] = photoMap[sourceId];
            break;
          }
          const sourceCity = (cities ?? []).find((item: any) => item.id === sourceId) as any;
          sourceId = sourceCity?.copied_from_city_id ?? null;
        }
      }
      return map;
    },
  });
}
