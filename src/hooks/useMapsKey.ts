import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMapsKey } from "@/lib/maps.functions";

export function useMapsKey() {
  const fn = useServerFn(getMapsKey);
  return useQuery({
    queryKey: ["maps-key"],
    queryFn: () => fn(),
    staleTime: Infinity,
  });
}