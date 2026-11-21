import { supabase } from "@/integrations/supabase/client";

const cache = new Map<string, { url: string; expiresAt: number }>();
const inFlight = new Map<string, Promise<string>>();
const TTL_SECONDS = 60 * 60;

export async function getPhotoUrl(storagePath: string): Promise<string> {
  const now = Date.now();
  const hit = cache.get(storagePath);
  if (hit && hit.expiresAt > now + 60_000) return hit.url;
  const pending = inFlight.get(storagePath);
  if (pending) return pending;

  const request = supabase.storage
    .from("travel-photos")
    .createSignedUrl(storagePath, TTL_SECONDS)
    .then(({ data, error }) => {
      if (error || !data?.signedUrl) throw error ?? new Error("No se pudo firmar la URL");
      cache.set(storagePath, { url: data.signedUrl, expiresAt: Date.now() + TTL_SECONDS * 1000 });
      return data.signedUrl;
    })
    .finally(() => inFlight.delete(storagePath));
  inFlight.set(storagePath, request);
  return request;
}
