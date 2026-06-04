import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";

async function geocode(query: string): Promise<{ lat: number; lng: number } | null> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!lovableKey || !mapsKey) return null;
  const res = await fetch(
    `${GATEWAY_URL}/maps/api/geocode/json?address=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": mapsKey } },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as any;
  const loc = data?.results?.[0]?.geometry?.location;
  if (!loc || typeof loc.lat !== "number" || typeof loc.lng !== "number") return null;
  return { lat: loc.lat, lng: loc.lng };
}

export const geocodeCity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: city } = await supabase
      .from("cities")
      .select("id,name,country,lat,lng")
      .eq("id", data.id)
      .maybeSingle();
    if (!city) return { ok: false as const };
    if (city.lat != null && city.lng != null) return { ok: true as const, lat: city.lat, lng: city.lng };
    const q = [city.name, city.country].filter(Boolean).join(", ");
    const coords = await geocode(q);
    if (!coords) return { ok: false as const };
    await supabase.from("cities").update({ lat: coords.lat, lng: coords.lng }).eq("id", data.id);
    return { ok: true as const, ...coords };
  });

export const geocodeMissingCities = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: cities } = await supabase
      .from("cities")
      .select("id,name,country,lat,lng")
      .or("lat.is.null,lng.is.null");
    if (!cities || cities.length === 0) return { updated: 0 };
    let updated = 0;
    for (const c of cities) {
      const q = [c.name, c.country].filter(Boolean).join(", ");
      const coords = await geocode(q);
      if (!coords) continue;
      const { error } = await supabase
        .from("cities")
        .update({ lat: coords.lat, lng: coords.lng })
        .eq("id", c.id);
      if (!error) updated++;
    }
    return { updated };
  });