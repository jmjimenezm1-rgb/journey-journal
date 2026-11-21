import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { resolveCopiedIds } from "@/lib/copied-media";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Instagram, Trash2, Lock, Globe, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { MediaViewerDialog } from "@/components/MediaViewer";

function isValidInstagramUrl(url: string) {
  return /^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(url.trim());
}

type Props = { tripId?: string; sourceTripId?: string | null; cityId?: string; sourceCityId?: string | null; canEdit: boolean; collapsible?: boolean; defaultOpen?: boolean; hideEmptyMessage?: boolean };
type CitySite = { id: string; name: string; site_type: "place" | "restaurant" | "hotel" };

function siteValue(siteType: CitySite["site_type"], id: string) {
  return `${siteType}:${id}`;
}

function parseSiteValue(value: string) {
  if (value === "none") return { site_type: null, site_id: null };
  const separator = value.indexOf(":");
  if (separator < 1) return { site_type: null, site_id: null };
  return { site_type: value.slice(0, separator), site_id: value.slice(separator + 1) };
}

export function InstagramEmbeds({ tripId, sourceTripId, cityId, sourceCityId, canEdit, collapsible = false, defaultOpen = true, hideEmptyMessage = false }: Props) {
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [selectedTripId, setSelectedTripId] = useState("none");
  const [selectedCityId, setSelectedCityId] = useState("none");
  const [selectedPlaceId, setSelectedPlaceId] = useState("none");
  const [saving, setSaving] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(defaultOpen);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const key = ["instagram-embeds", canEdit ? "private" : "public", tripId ?? null, sourceTripId ?? null, cityId ?? null, sourceCityId ?? null];
  const { data: items, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = supabase
        .from("instagram_embeds")
        .select("id,user_id,url,caption,city_id,trip_id,city_name,country,site_id,site_name,site_type,created_at,visibility,is_favorite")
        .order("created_at", { ascending: false });
      if (tripId) q = q.in("trip_id", await resolveCopiedIds("trips", tripId, "copied_from_trip_id"));
      if (cityId) q = q.in("city_id", await resolveCopiedIds("cities", cityId, "copied_from_city_id"));
      if (!canEdit) q = q.eq("visibility", "public");
      const { data } = await q;
      return data ?? [];
    },
  });

  const { data: cityTrips } = useQuery({
    queryKey: ["instagram-city-trips", cityId],
    enabled: Boolean(cityId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("trip_id, trips:trip_id(id,name)")
        .eq("city_id", cityId!);
      if (error) throw error;
      return (data ?? []).map((row: any) => row.trips).filter(Boolean) as Array<{ id: string; name: string }>;
    },
  });

  const { data: tripCities } = useQuery({
    queryKey: ["instagram-trip-cities", tripId],
    enabled: Boolean(tripId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("city_id, cities:city_id(id,name,country)")
        .eq("trip_id", tripId!);
      if (error) throw error;
      return (data ?? []).map((row: any) => row.cities).filter(Boolean) as Array<{ id: string; name: string; country: string | null }>;
    },
  });

  const { data: citySites = [] } = useQuery<CitySite[]>({
    queryKey: ["instagram-city-sites", cityId],
    enabled: Boolean(cityId),
    queryFn: async () => {
      const [places, restaurants, hotels] = await Promise.all([
        supabase.from("places").select("id,name").eq("city_id", cityId!).order("name"),
        supabase.from("restaurants").select("id,name").eq("city_id", cityId!).order("name"),
        supabase.from("hotels").select("id,name").eq("city_id", cityId!).order("name"),
      ]);
      const failed = [places, restaurants, hotels].find((result) => result.error);
      if (failed?.error) throw failed.error;
      return [
        ...(places.data ?? []).map((item) => ({ ...item, site_type: "place" as const })),
        ...(restaurants.data ?? []).map((item) => ({ ...item, site_type: "restaurant" as const })),
        ...(hotels.data ?? []).map((item) => ({ ...item, site_type: "hotel" as const })),
      ];
    },
  });

  const add = async () => {
    if (!isValidInstagramUrl(url)) {
      toast.error("Introduce una URL válida de Instagram (post o reel)");
      return;
    }
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const linkedTripId = tripId ?? (selectedTripId !== "none" && cityTrips?.some((trip) => trip.id === selectedTripId) ? selectedTripId : null);
    const linkedCityId = cityId ?? (selectedCityId !== "none" && tripCities?.some((city) => city.id === selectedCityId) ? selectedCityId : null);
    const linkedSite = cityId && citySites.some((site) => siteValue(site.site_type, site.id) === selectedPlaceId)
      ? parseSiteValue(selectedPlaceId)
      : { site_type: null, site_id: null };
    if (cityId && selectedTripId !== "none" && !cityTrips?.some((trip) => trip.id === selectedTripId)) {
      setSaving(false);
      toast.error("El viaje seleccionado no pertenece a esta ciudad");
      return;
    }
    if (tripId && selectedCityId !== "none" && !tripCities?.some((city) => city.id === selectedCityId)) {
      setSaving(false);
      toast.error("La ciudad seleccionada no pertenece a este viaje");
      return;
    }
    const { error } = await supabase.from("instagram_embeds").insert({
      user_id: user.id,
      url: url.trim().split("?")[0],
      caption: caption.trim().slice(0, 500) || null,
      trip_id: linkedTripId,
      city_id: linkedCityId,
      site_type: linkedSite.site_type,
      site_id: linkedSite.site_id,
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

  const assignPlace = async (itemId: string, selectedSite: string) => {
    const { site_type, site_id } = parseSiteValue(selectedSite);
    const { error } = await supabase.from("instagram_embeds").update({
      site_type,
      site_id,
    }).eq("id", itemId);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: key });
  };

  if (hideEmptyMessage && !canEdit && !isLoading && (isError || !items?.length)) return null;

  return (
    <section className="space-y-4">
      <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
        <Instagram className="h-5 w-5 text-primary" /> Instagram
        {collapsible && (
          <button
            type="button"
            onClick={() => setSectionOpen((open) => !open)}
            aria-expanded={sectionOpen}
            aria-label={sectionOpen ? "Ocultar Instagram" : "Mostrar Instagram"}
            title={sectionOpen ? "Ocultar Instagram" : "Mostrar Instagram"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${sectionOpen ? "rotate-180" : ""}`} />
          </button>
        )}
      </h2>
      {(!collapsible || sectionOpen) && <>
      {canEdit && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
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
          <div className="grid gap-2 md:grid-cols-2">
            {cityId && (
              <Select value={selectedTripId} onValueChange={setSelectedTripId}>
                <SelectTrigger><SelectValue placeholder="Viaje de esta ciudad (opcional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin viaje</SelectItem>
                  {cityTrips?.map((trip) => <SelectItem key={trip.id} value={trip.id}>{trip.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {cityId && (
              <Select value={selectedPlaceId} onValueChange={setSelectedPlaceId}>
                <SelectTrigger><SelectValue placeholder="Lugar de esta ciudad (opcional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin lugar</SelectItem>
                  {citySites.map((site) => <SelectItem key={siteValue(site.site_type, site.id)} value={siteValue(site.site_type, site.id)}>{site.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {tripId && (
              <Select value={selectedCityId} onValueChange={setSelectedCityId}>
                <SelectTrigger><SelectValue placeholder="Ciudad de este viaje (opcional)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin ciudad</SelectItem>
                  {tripCities?.map((city) => <SelectItem key={city.id} value={city.id}>{city.name}{city.country ? `, ${city.country}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Pega el enlace de un post o reel público de Instagram.</p>
        </div>
      )}
      {items && items.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((it: any) => (
            <div key={it.id} className="rounded-2xl border border-border bg-card p-3 shadow-soft">
              <div className="relative block w-full rounded-xl text-left">
                <iframe
                  src={`${String(it.url).replace(/\/$/, "")}/embed`}
                  title={it.caption ?? "Instagram"}
                  loading="lazy"
                  scrolling="no"
                  className="h-[520px] w-full rounded-xl border-0 bg-white"
                />
                <button type="button" onClick={() => setSelectedId(it.id)} className="absolute bottom-12 left-[16%] right-[16%] top-0 z-10 cursor-zoom-in" aria-label="Ampliar post de Instagram" />
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedId(it.id)} className="mt-2 w-full">
                  Ampliar post
                </Button>
              </div>
              {it.caption && <p className="mt-2 text-sm text-foreground/80">{it.caption}</p>}
              {canEdit && ((cityId && it.city_id === cityId) || (tripId && it.trip_id === tripId)) && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {cityId && (
                    <Select value={it.site_type && it.site_id ? siteValue(it.site_type, it.site_id) : "none"} onValueChange={(value) => void assignPlace(it.id, value)}>
                      <SelectTrigger className="h-8 min-w-36 text-xs"><SelectValue placeholder="Asignar lugar" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin lugar</SelectItem>
                        {citySites.map((site) => <SelectItem key={siteValue(site.site_type, site.id)} value={siteValue(site.site_type, site.id)}>{site.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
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
      ) : hideEmptyMessage ? null : (
        <p className="text-sm text-muted-foreground">Todavía no hay enlaces de Instagram.</p>
      )}
      <MediaViewerDialog
        items={(items ?? []).map((item: any) => ({ id: item.id, kind: "instagram" as const, url: item.url, caption: item.caption }))}
        selectedId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => { if (!open) setSelectedId(null); }}
      />
      </>}
    </section>
  );
}
