import { supabase } from "@/integrations/supabase/client";

export type SiteKind = "place" | "restaurant" | "hotel";

export type Site = {
  id: string;
  kind: SiteKind;
  name: string;
  city_id: string | null;
  trip_id: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  google_maps_url: string | null;
};

export const SITE_KIND_LABEL: Record<SiteKind, string> = {
  place: "Lugar",
  restaurant: "Restaurante",
  hotel: "Hotel",
};

const TABLES: Record<SiteKind, string> = {
  place: "places",
  restaurant: "restaurants",
  hotel: "hotels",
};

const SITES_PAGE_SIZE = 1000;

export async function fetchSites(
  cityIds?: string[],
  userId?: string,
  publicOnly = false,
): Promise<Site[]> {
  const out: Site[] = [];

  console.log("fetchSites");
  console.log("cityIds =", cityIds);

  for (const kind of Object.keys(TABLES) as SiteKind[]) {
    let from = 0;
    while (true) {
      let q = supabase
        .from(TABLES[kind] as any)
        .select("id,name,city_id,trip_id,address,lat,lng,google_maps_url")
        .order("name");
      if (cityIds && cityIds.length) q = q.in("city_id", cityIds);
      if (userId) q = q.eq("user_id", userId);
      if (publicOnly) q = q.eq("visibility", "public");
      const { data, error } = await q.range(from, from + SITES_PAGE_SIZE - 1);

      if (error) {
        console.error("ERROR EN", TABLES[kind], error);
        break;
      }

      const rows = (data ?? []) as any[];
      for (const r of rows) {
        out.push({
          id: r.id,
          kind,
          name: r.name,
          city_id: r.city_id ?? null,
          trip_id: r.trip_id ?? null,
          address: r.address ?? null,
          lat: r.lat != null ? Number(r.lat) : null,
          lng: r.lng != null ? Number(r.lng) : null,
          google_maps_url: r.google_maps_url ?? null,
        });
      }

      if (rows.length < SITES_PAGE_SIZE) break;
      from += SITES_PAGE_SIZE;
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export const siteKey = (kind: SiteKind, id: string) => `${kind}:${id}`;

export function parseSiteKey(
  value: string | undefined | null,
): { kind: SiteKind; id: string } | null {
  if (!value || !value.includes(":")) return null;
  const [kind, id] = value.split(":");
  if (kind !== "place" && kind !== "restaurant" && kind !== "hotel") return null;
  return { kind, id };
}
