import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Instagram } from "lucide-react";

declare global {
  interface Window { instgrm?: { Embeds?: { process: () => void } } }
}

function loadInstagramScript() {
  if (typeof window === "undefined") return;
  if (window.instgrm?.Embeds) { window.instgrm.Embeds.process(); return; }
  const existing = document.querySelector<HTMLScriptElement>('script[src*="instagram.com/embed.js"]');
  if (existing) { existing.addEventListener("load", () => window.instgrm?.Embeds?.process()); return; }
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.instagram.com/embed.js";
  s.onload = () => window.instgrm?.Embeds?.process();
  document.body.appendChild(s);
}

/** Todos los posts de Instagram del viaje o la ciudad, en modo embed. */
export function TopInstagram({ tripId, cityId }: { tripId?: string; cityId?: string }) {
  const { data: items } = useQuery({
    queryKey: ["top-instagram", tripId ?? null, cityId ?? null],
    queryFn: async () => {
      let q = supabase.from("instagram_embeds").select("*").order("created_at", { ascending: false });
      if (tripId) q = q.eq("trip_id", tripId);
      if (cityId) q = q.eq("city_id", cityId);
      const { data } = await q;
      return data ?? [];
    },
  });

  useEffect(() => { if ((items?.length ?? 0) > 0) loadInstagramScript(); }, [items]);

  if (!items || items.length === 0) return null;

  return (
    <section data-ig-section>
      <h2 className="mb-4 flex items-center gap-2 font-display text-2xl font-semibold">
        <Instagram className="h-5 w-5" /> Lo mejor en Instagram
      </h2>
      <div data-ig-grid className="grid auto-rows-max grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((it: any, idx: number) => (
          <div key={`wrap-${it.id}`} className="min-w-0">
            {/* Tarjeta compacta para PDF: foto pública si está disponible, texto si no. */}
            <a
              data-pdf-only
              data-pdf-avoid-break="post"
              href={it.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden rounded-xl border border-border bg-card px-3 py-2 no-underline"
            >
              <span className="flex items-center gap-3">
                <img data-pdf-instagram-photo={it.url} alt="" className="hidden" />
                <span className="min-w-0">
                  <strong className="block text-sm text-primary">Post {idx + 1} · Abrir en Instagram</strong>
                  {it.caption && <span className="mt-1 block break-words text-xs leading-snug text-foreground">{String(it.caption).replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s{2,}/g, " ")}</span>}
                </span>
              </span>
            </a>
            <div data-ig-embed>
              <blockquote
                className="instagram-media min-w-0 w-full overflow-hidden [&>iframe]:!m-0 [&>iframe]:!block [&>iframe]:!h-auto [&>iframe]:!min-w-0 [&>iframe]:!max-w-full [&>iframe]:!w-full"
                data-instgrm-permalink={it.url}
                data-instgrm-version="14"
                style={{ background: "#FFF", border: 0, boxSizing: "border-box", margin: 0, maxWidth: "100%", minHeight: 540, overflow: "hidden", width: "100%" }}
              >
                <a href={it.url} target="_blank" rel="noopener noreferrer">{it.caption ?? "Ver en Instagram"}</a>
              </blockquote>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
