import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Instagram, Trash2, Lock, Globe } from "lucide-react";
import { toast } from "sonner";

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

function isValidInstagramUrl(url: string) {
  return /^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(url.trim());
}

type Props = { tripId?: string; cityId?: string; canEdit: boolean };

export function InstagramEmbeds({ tripId, cityId, canEdit }: Props) {
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [saving, setSaving] = useState(false);

  const key = ["instagram-embeds", tripId ?? null, cityId ?? null];
  const { data: items } = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = supabase.from("instagram_embeds").select("*").order("created_at", { ascending: false });
      if (tripId) q = q.eq("trip_id", tripId);
      if (cityId) q = q.eq("city_id", cityId);
      const { data } = await q;
      return data ?? [];
    },
  });

  useEffect(() => { if ((items?.length ?? 0) > 0) loadInstagramScript(); }, [items]);

  const add = async () => {
    if (!isValidInstagramUrl(url)) {
      toast.error("Introduce una URL válida de Instagram (post o reel)");
      return;
    }
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const { error } = await supabase.from("instagram_embeds").insert({
      user_id: user.id,
      url: url.trim().split("?")[0],
      caption: caption.trim().slice(0, 500) || null,
      trip_id: tripId ?? null,
      city_id: cityId ?? null,
      visibility: "private",
    });
    setSaving(false);
    if (error) toast.error(error.message);
    else { setUrl(""); setCaption(""); toast.success("Enlace añadido"); qc.invalidateQueries({ queryKey: key }); }
  };

  const del = async (id: string) => {
    if (!confirm("¿Eliminar este enlace?")) return;
    await supabase.from("instagram_embeds").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: key });
  };

  const toggleVis = async (item: any) => {
    const next = item.visibility === "public" ? "private" : "public";
    await supabase.from("instagram_embeds").update({ visibility: next }).eq("id", item.id);
    qc.invalidateQueries({ queryKey: key });
  };

  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
        <Instagram className="h-5 w-5 text-primary" /> Instagram
      </h2>
      {canEdit && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
          <div className="flex flex-col gap-2 md:flex-row">
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.instagram.com/p/…"
              className="flex-1"
            />
            <Input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Pie de foto (opcional)"
              maxLength={500}
              className="flex-1"
            />
            <Button onClick={add} disabled={saving}>Añadir</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Pega el enlace de un post o reel público de Instagram.</p>
        </div>
      )}
      {items && items.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((it: any) => (
            <div key={it.id} className="rounded-2xl border border-border bg-card p-3 shadow-soft">
              <blockquote
                className="instagram-media"
                data-instgrm-permalink={it.url}
                data-instgrm-version="14"
                style={{ background: "#FFF", border: 0, margin: 0, minWidth: "100%", padding: 0 }}
              >
                <a href={it.url} target="_blank" rel="noreferrer">Ver en Instagram</a>
              </blockquote>
              {it.caption && <p className="mt-2 text-sm text-foreground/80">{it.caption}</p>}
              {canEdit && (
                <div className="mt-2 flex justify-between">
                  <Button size="sm" variant="ghost" onClick={() => toggleVis(it)}>
                    {it.visibility === "public" ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    {it.visibility === "public" ? "Público" : "Privado"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => del(it.id)} className="text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Todavía no hay enlaces de Instagram.</p>
      )}
    </section>
  );
}