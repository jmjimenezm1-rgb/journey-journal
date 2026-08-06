import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Icono de marcador de Google Maps para ciudades no visitadas. */
export const BLUE_MARKER = "https://maps.google.com/mapfiles/ms/icons/blue-dot.png";
export const RED_MARKER = "https://maps.google.com/mapfiles/ms/icons/red-dot.png";

/** Ciudades consideradas visitadas: las incluidas en viajes en curso o finalizados. */
export function useVisitedCities() {
  return useQuery({
    queryKey: ["visited-city-ids"],
    queryFn: async () => {
      const { data } = await supabase
        .from("trip_cities")
        .select("city_id,trips:trip_id(status)");
      const set = new Set<string>();
      for (const r of (data ?? []) as any[]) {
        if (r.trips?.status === "finished" || r.trips?.status === "ongoing") set.add(r.city_id);
      }
      return set;
    },
  });
}

export const markerIcon = (visited: boolean) => (visited ? RED_MARKER : BLUE_MARKER);
