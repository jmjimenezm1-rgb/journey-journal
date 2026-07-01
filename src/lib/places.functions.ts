import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";

const SEARCH_FIELDS = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.googleMapsUri",
  "places.rating",
  "places.internationalPhoneNumber",
  "places.nationalPhoneNumber",
  "places.websiteUri",
  "places.primaryTypeDisplayName",
  "places.types",
  "places.addressComponents",
].join(",");

const DETAIL_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "googleMapsUri",
  "rating",
  "userRatingCount",
  "internationalPhoneNumber",
  "nationalPhoneNumber",
  "websiteUri",
  "primaryTypeDisplayName",
  "types",
  "editorialSummary",
  "addressComponents",
].join(",");

function keys() {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!lovableKey || !mapsKey) throw new Error("Google Maps no está configurado");
  return { lovableKey, mapsKey };
}

export type PlaceSuggestion = {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  googleMapsUri: string | null;
  rating: number | null;
  phone: string | null;
  website: string | null;
  primaryType: string | null;
  types: string[];
  country: string | null;
};

function mapPlace(p: any): PlaceSuggestion {
  const country =
    p?.addressComponents?.find((c: any) => (c?.types ?? []).includes("country"))?.longText ?? null;
  return {
    id: p?.id,
    name: p?.displayName?.text ?? p?.name ?? "",
    address: p?.formattedAddress ?? null,
    lat: p?.location?.latitude ?? null,
    lng: p?.location?.longitude ?? null,
    googleMapsUri: p?.googleMapsUri ?? null,
    rating: typeof p?.rating === "number" ? p.rating : null,
    phone: p?.internationalPhoneNumber ?? p?.nationalPhoneNumber ?? null,
    website: p?.websiteUri ?? null,
    primaryType: p?.primaryTypeDisplayName?.text ?? null,
    types: p?.types ?? [],
    country,
  };
}

export const searchPlaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { query: string; bias?: { lat: number; lng: number; radiusMeters?: number } | null }) => {
    const q = String(input?.query ?? "").trim().slice(0, 200);
    if (q.length < 2) throw new Error("Escribe al menos 2 caracteres");
    return { query: q, bias: input?.bias ?? null };
  })
  .handler(async ({ data }) => {
    const { lovableKey, mapsKey } = keys();
    const body: any = { textQuery: data.query, languageCode: "es" };
    if (data.bias) {
      body.locationBias = {
        circle: {
          center: { latitude: data.bias.lat, longitude: data.bias.lng },
          radius: data.bias.radiusMeters ?? 20000,
        },
      };
    }
    const res = await fetch(`${GATEWAY_URL}/places/v1/places:searchText`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": mapsKey,
        "Content-Type": "application/json",
        "X-Goog-FieldMask": SEARCH_FIELDS,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`Google Places: ${res.status} ${t.slice(0, 200)}`);
    }
    const json: any = await res.json();
    const results: PlaceSuggestion[] = (json?.places ?? []).map(mapPlace);
    return { results };
  });

export const getPlaceDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { placeId: string }) => {
    const id = String(input?.placeId ?? "").trim();
    if (!id) throw new Error("placeId requerido");
    return { placeId: id };
  })
  .handler(async ({ data }) => {
    const { lovableKey, mapsKey } = keys();
    const res = await fetch(`${GATEWAY_URL}/places/v1/places/${encodeURIComponent(data.placeId)}?languageCode=es`, {
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": mapsKey,
        "X-Goog-FieldMask": DETAIL_FIELDS,
      },
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`Google Places: ${res.status} ${t.slice(0, 200)}`);
    }
    const p: any = await res.json();
    return { place: mapPlace(p) };
  });