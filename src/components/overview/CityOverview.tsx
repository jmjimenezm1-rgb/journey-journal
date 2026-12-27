import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import { PointsMap, type MapPoint } from "@/components/overview/PointsMap";
import { TopInstagram } from "@/components/overview/TopInstagram";
import { PrintPdfButton } from "@/components/overview/PrintPdfButton";
import { BackButton } from "@/components/BackButton";
import { resolveCopiedIds } from "@/lib/copied-media";
import { fetchCityRoutes } from "@/lib/city-routes";
import { RELEVANCE_ORDER, type Relevance } from "@/lib/relevance";
import { Clock, Coins, Hotel as HotelIcon, Landmark, Languages, MapPin, Star, Sun, Utensils } from "lucide-react";
import { restaurantCategoryLabel } from "@/lib/restaurant-categories";

function rank(item: any) {
  const r = (item.relevance ?? "otros") as Relevance;
  return (RELEVANCE_ORDER[r] ?? 4) * 100 - Number(item.rating ?? item.google_rating ?? 0);
}

/** Devuelve los imprescindibles y, si no hay, los N mejores por relevancia y valoración. */
function pick(items: any[], fallbackCount: number) {
  const must = items.filter((i) => i.relevance === "imprescindible");
  if (must.length) return must.sort((a, b) => rank(a) - rank(b));
  return [...items].sort((a, b) => rank(a) - rank(b)).slice(0, fallbackCount);
}

function openTarget(t: any) {
  const url = t?.google_maps_url || t?.website;
  if (url) window.open(url, "_blank", "noopener,noreferrer");
}

function ItemCard({ item, extra }: { item: any; extra?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => openTarget(item)}
      data-pdf-avoid-break="item"
      className="rounded-xl border border-border bg-card p-5 text-left shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="font-display text-lg font-semibold">{item.name}</h4>
        {item.rating ? (
          <span className="flex items-center gap-0.5 text-amber-accent">
            {Array.from({ length: Number(item.rating) }).map((_, i) => <Star key={i} className="h-3.5 w-3.5 fill-current" />)}
          </span>
        ) : null}
      </div>
      {extra}
      {item.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{item.address}</p>}
    </button>
  );
}

function Group({ title, icon, items, extra }: { title: string; icon: React.ReactNode; items: any[]; extra?: (i: any) => React.ReactNode }) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2 font-display text-2xl font-semibold">{icon}{title}</h2>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {items.map((i) => <ItemCard key={i.id} item={i} extra={extra?.(i)} />)}
      </div>
    </section>
  );
}

const OVERVIEW_SITE_ORDER: Record<string, number> = { place: 0, hotel: 1, restaurant: 2 };

function OverviewSitesTable({ sites, city }: { sites: any[]; city: any }) {
  if (!sites.length) return null;
  const orderedSites = [...sites].sort((a, b) => OVERVIEW_SITE_ORDER[a.kind] - OVERVIEW_SITE_ORDER[b.kind] || String(a.name).localeCompare(String(b.name)));

  return (
    <section data-pdf-avoid-break="sites">
      <h2 className="mb-4 font-display text-2xl font-semibold">Sitios de la ciudad</h2>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 p-1.5" aria-label="Abrir en Google Maps"></th>
              <th className="p-3">Nombre</th>
              <th className="p-3">Direcci�n</th>
            </tr>
          </thead>
          <tbody>
            {orderedSites.map((site) => (
              <tr key={`${site.kind}:${site.id}`} className="border-t border-border/60 hover:bg-secondary/40">
                <td className="w-10 p-1.5 text-right">
                  <a
                    href={site.google_maps_url ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([site.name, city.name, city.country].filter(Boolean).join(", "))}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir en Google Maps"
                    aria-label={`Abrir ${site.name} en Google Maps`}
                    className="inline-flex items-center justify-center rounded-md p-1.5 text-primary transition hover:bg-secondary"
                  >
                    {site.kind === "place" ? <Landmark className="h-4 w-4" /> : site.kind === "hotel" ? <HotelIcon className="h-4 w-4" /> : <Utensils className="h-4 w-4" />}
                  </a>
                </td>
                <td className="p-3 font-medium">{site.name}</td>
                <td className="p-3 text-muted-foreground">{site.address ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function CityOverview({ cityId, publicMode = false }: { cityId: string; publicMode?: boolean }) {
  const { data: city, isLoading } = useQuery({
    queryKey: ["overview-city", cityId, publicMode],
    queryFn: async () => {
      let q = supabase.from("cities").select("id,name,country,description,best_season,currency,language,recommended_days,cover_url,relevance,visibility,lat,lng,address,climate,cost_level,google_maps_url,google_place_id,google_rating,phone,website,copied_from_city_id").eq("id", cityId);
      if (publicMode) q = q.eq("visibility", "public");
      return (await q.maybeSingle()).data;
    },
  });

  const { data: cover } = useQuery({
    queryKey: ["overview-city-cover", cityId, (city as any)?.copied_from_city_id],
    enabled: Boolean(city),
    queryFn: async () =>
      (await supabase.from("photos").select("storage_path").in("city_id", await resolveCopiedIds("cities", cityId, "copied_from_city_id")).eq("is_cover", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data,
  });

  const { data: places } = useQuery({
    queryKey: ["overview-city-places", cityId],
    queryFn: async () => (await supabase.from("places").select("id,name,description,address,city_id,lat,lng,category,relevance,rating,visited,visibility,cover_url,google_rating,phone,website,google_maps_url,categoria,motivo_visita,duracion_estimada_min,coste_estimado,horario_visita,prioridad").eq("city_id", cityId)).data ?? [],
  });
  const { data: restaurants } = useQuery({
    queryKey: ["overview-city-restaurants", cityId],
    queryFn: async () => (await supabase.from("restaurants").select("id,name,description,address,city_id,lat,lng,relevance,rating,visited,visibility,google_rating,phone,website,google_maps_url,cuisine,price_level,horario,notes,motivo_visita,coste_estimado").eq("city_id", cityId)).data ?? [],
  });
  const { data: hotels } = useQuery({
    queryKey: ["overview-city-hotels", cityId],
    queryFn: async () => (await supabase.from("hotels").select("id,name,address,city_id,lat,lng,relevance,rating,visited,visibility,google_rating,phone,website,google_maps_url,notes,price,numero_noches,check_in,check_out,booking_url").eq("city_id", cityId)).data ?? [],
  });
  const { data: routes } = useQuery({
    queryKey: ["overview-city-routes", cityId],
    queryFn: () => fetchCityRoutes(cityId),
  });

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!city) return <p className="text-muted-foreground">Esta ciudad no está disponible.</p>;

  const overviewSites = [
    ...(places ?? []).map((item: any) => ({ ...item, kind: "place" as const })),
    ...(restaurants ?? []).map((item: any) => ({ ...item, kind: "restaurant" as const })),
    ...(hotels ?? []).map((item: any) => ({ ...item, kind: "hotel" as const })),
  ];

  return (
    <div className="space-y-10">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {publicMode && <BackButton className="mt-1 border-primary text-primary hover:bg-primary/10" />}
          <div>
          <p className="text-xs uppercase tracking-[0.2em] text-primary">Lo principal</p>
          <h1 className="mt-2 font-display text-4xl font-bold">{city.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-muted-foreground"><MapPin className="h-4 w-4" />{city.country}</p>
          </div>
        </div>
        <PrintPdfButton title={`Ciudad ${city.name}`} />
      </div>

      <div data-pdf-avoid-break="cover" className="overflow-hidden rounded-3xl border border-border bg-secondary">
        <div className="aspect-[21/9]">
          {cover?.storage_path ? (
            <HeicImage storagePath={cover.storage_path} alt={city.name} className="h-full w-full object-cover" />
          ) : city.cover_url ? (
            <img src={city.cover_url} alt={city.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-primary"><Landmark className="h-12 w-12" /></div>
          )}
        </div>
      </div>

      {city.description && (
        <section>
          {/* <h2 className="mb-3 font-display text-2xl font-semibold">Descripción</h2> */}
          <p className="max-w-3xl leading-relaxed text-foreground/85">{city.description}</p>
        </section>
      )}
      
    {/*  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"> */}
      {/* {city.best_season && <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground"><Sun className="mr-1 inline h-3.5 w-3.5" />Mejor época</p><p className="mt-1 font-semibold">{city.best_season}</p></div>} */}
       {/* {city.currency && <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground"><Coins className="mr-1 inline h-3.5 w-3.5" />Moneda</p><p className="mt-1 font-semibold">{city.currency}</p></div>} */}
       {/* {city.language && <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground"><Languages className="mr-1 inline h-3.5 w-3.5" />Idioma</p><p className="mt-1 font-semibold">{city.language}</p></div>} */}
      {/* {city.recommended_days && <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs uppercase tracking-wider text-muted-foreground"><Clock className="mr-1 inline h-3.5 w-3.5" />Días recomendados</p><p className="mt-1 font-semibold">{city.recommended_days}</p></div>} */}
        {/*   </div> */}
      

      {(routes ?? []).length > 0 && (
        <section className="space-y-6">
          <h2 className="font-display text-2xl font-semibold">Rutas en el mapa</h2>
          {(routes ?? []).map((r) => {
            const stops = r.days.flatMap((d) => d.stops).filter((s) => s.target?.lat != null && s.target?.lng != null);
            const points: MapPoint[] = stops.map((s) => ({
              id: s.target!.id,
              name: s.target!.name,
              lat: Number(s.target!.lat),
              lng: Number(s.target!.lng),
            }));
            return (
              <div key={r.id}>
                <h3 className="mb-2 font-medium">{r.title}</h3>
                <PointsMap
                  points={points}
                  onPointClick={(p) => {
                    const t = stops.find((s) => s.target!.id === p.id)?.target;
                    openTarget(t);
                  }}
                />
              </div>
            );
          })}
        </section>
      )}

      <Group
        title="Lugares imprescindibles"
        icon={<Landmark className="h-5 w-5" />}
        items={pick(places ?? [], 5)}
        extra={(p) => (p.description ? <p className="mt-2 text-sm text-foreground/80 line-clamp-3">{p.description}</p> : null)}
      />
      <Group
        title="Restaurantes"
        icon={<Utensils className="h-5 w-5" />}
        items={pick(restaurants ?? [], 3).slice(0, 3)}
        extra={(r) => <p className="mt-1 text-xs text-muted-foreground">{[restaurantCategoryLabel(r.cuisine), r.price_level].filter(Boolean).join(" · ")}</p>}
      />
      <Group
        title="Hoteles"
        icon={<HotelIcon className="h-5 w-5" />}
        items={pick(hotels ?? [], 2).slice(0, 2)}
        extra={(h) => (h.notes ? <p className="mt-2 text-sm text-foreground/80 line-clamp-2">{h.notes}</p> : null)}
      />

      <OverviewSitesTable sites={overviewSites} city={city} />

      <TopInstagram cityId={cityId} />
    </div>
  );
}
