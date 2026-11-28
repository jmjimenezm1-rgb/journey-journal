import { supabase } from "@/integrations/supabase/client";

const cache = new Map<string, { url: string; expiresAt: number }>();
const inFlight = new Map<string, Promise<string>>();
const TTL_SECONDS = 60 * 60;

type Waiter = { resolve: (url: string) => void; reject: (e: unknown) => void };
let queue = new Map<string, Waiter[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Firma en lote todas las rutas pedidas en el mismo instante (una sola petición). */
async function flush() {
  const batch = queue;
  queue = new Map();
  timer = null;
  const paths = [...batch.keys()];
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    try {
      const { data, error } = await supabase.storage.from("travel-photos").createSignedUrls(chunk, TTL_SECONDS);
      if (error) throw error;
      const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
      for (const path of chunk) {
        const url = byPath.get(path);
        const waiters = batch.get(path) ?? [];
        if (url) {
          cache.set(path, { url, expiresAt: Date.now() + TTL_SECONDS * 1000 });
          waiters.forEach((w) => w.resolve(url));
        } else waiters.forEach((w) => w.reject(new Error("No se pudo firmar la URL")));
      }
    } catch (e) {
      chunk.forEach((p) => (batch.get(p) ?? []).forEach((w) => w.reject(e)));
    }
  }
}

export async function getPhotoUrl(storagePath: string): Promise<string> {
  const hit = cache.get(storagePath);
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.url;
  const pending = inFlight.get(storagePath);
  if (pending) return pending;
  const request = new Promise<string>((resolve, reject) => {
    const list = queue.get(storagePath) ?? [];
    list.push({ resolve, reject });
    queue.set(storagePath, list);
    if (!timer) timer = setTimeout(flush, 15);
  }).finally(() => inFlight.delete(storagePath));
  inFlight.set(storagePath, request);
  return request;
}

/** Precarga firmas para una lista de rutas (p. ej. portadas). */
export function prefetchPhotoUrls(paths: string[]) {
  paths.forEach((p) => void getPhotoUrl(p).catch(() => {}));
}
