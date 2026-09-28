import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { IconAction } from "@/components/IconAction";
import { HeicImage } from "@/components/HeicImage";
import { Table2, Map as MapIcon, ArrowLeft, Landmark, Images, ExternalLink, Hotel, UtensilsCrossed, Route as RouteIcon } from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import { fetchSites, SITE_KIND_LABEL, type Site } from "@/lib/sites";
import { fetchCityRoutes, type CityRoute } from "@/lib/city-routes";

export const Route = createFileRoute("/_authenticated/countries/$country/cities/$cityId")({
  head: ({ params }) => ({
    meta: [
      { title: `Ciudad · ${params.country} · Atlas` },
      { name: "description", content: `Sitios, fotografías y publicaciones registradas en esta ciudad de ${params.country}.` },
      { property: "og:title", content: `Ciudad · ${params.country} · Atlas` },
      { property: "og:description", content: `Sitios e imágenes de la ciudad en ${params.country}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({ tab: s.tab === "media" || s.tab === "routes" ? s.tab : "sites" }),
  component: CountryCityDetail,
});

function CountryCityDetail() {
  const { country, cityId } = Route.useParams();
  const { tab } = Route.useSearch();

console.log("CITY DETAIL",
{
country,
cityId,
tab,
url: window.location.href
}
);
  
  const navigate = useNavigate();
  const [view, setView] = useState<"table" | "map">("table");

 const { data: city } = useQuery({
    queryKey: ["cc-city", cityId],
    queryFn: async () => (await supabase.from("cities").select("id,name,country,lat,lng").eq("id", cityId).maybeSingle()).data,
  });

console.log("CITY ID =", cityId);

  
  const { data: sites } = useQuery({
    queryKey: ["cc-sites", cityId],
    queryFn: () => fetchSites([cityId]),
  });

  const { data: media } = useQuery({
    queryKey: ["cc-media", cityId],
    queryFn: async () => {
      const [photos, embeds] = await Promise.all([
        supabase.from("photos").select("id,caption,storage_path,lat,lng,site_name,city_name,taken_at").eq("city_id", cityId),
        supabase.from("instagram_embeds").select("id,caption,url,site_name,city_name,taken_at").eq("city_id", cityId),
      ]);
      return [
        ...((photos.data ?? []) as any[]).map((p) => ({ ...p, kind: "photo" as const })),
        ...((embeds.data ?? []) as any[]).map((e) => ({ ...e, kind: "instagram" as const, lat: null, lng: null })),
      ];
    },
  });

  const { data: routes } = useQuery({
    queryKey: ["cc-routes", cityId],
    queryFn: () => fetchCityRoutes(cityId),
  });

  const setTab = (next: "sites" | "media" | "routes") =>
    navigate({ to: "/countries/$country/cities/$cityId", params: { country, cityId }, search: { tab: next } });

  return (
    <div className="container mx-auto space-y-6 px-6 py-8">
      <Link to="/countries/$country" params={{ country }} search={{ countryTab: "cities" } as any} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> {country}
      </Link>

      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-3xl font-bold">{city?.name ?? "Ciudad"}</h1>
          <p className="text-sm text-muted-foreground">{(sites ?? []).length} sitios · {(media ?? []).length} imágenes y posts</p>
        </div>
        <div className="inline-flex shrink-0 rounded-md border border-input p-0.5">
          <IconAction icon={Table2} label="Vista tabla" labelFrom="lg" variant="ghost" active={view === "table"} onClick={() => setView("table")} className={view === "table" ? "bg-secondary text-foreground" : ""} />
          <IconAction icon={MapIcon} label="Vista mapa" labelFrom="lg" variant="ghost" active={view === "map"} onClick={() => setView("map")} className={view === "map" ? "bg-secondary text-foreground" : ""} />
        </div>
      </header>

      <div className="inline-flex rounded-md border border-input p-0.5">
        <IconAction icon={Landmark} label="Sitios" labelFrom="lg" variant="ghost" active={tab === "sites"} onClick={() => setTab("sites")} className={tab === "sites" ? "bg-secondary text-foreground" : ""} />
        <IconAction icon={Images} label="Imágenes y posts" labelFrom="lg" variant="ghost" active={tab === "media"} onClick={() => setTab("media")} className={tab === "media" ? "bg-secondary text-foreground" : ""} />
        {(routes ?? []).length > 0 && <IconAction icon={RouteIcon} label="Rutas" labelFrom="lg" variant="ghost" active={tab === "routes"} onClick={() => setTab("routes")} className={tab === "routes" ? "bg-secondary text-foreground" : ""} />}
      </div>

      {tab === "routes" ? (
        <RoutesList routes={routes ?? []} city={city} />
      ) : tab === "sites" ? (
        view === "table" ? <SitesTable sites={sites ?? []} /> : <PointsMap points={(sites ?? []).map((s) => ({ id: s.id, title: `${SITE_KIND_LABEL[s.kind]} · ${s.name}`, lat: s.lat, lng: s.lng }))} fallback={city} connectPoints={false} />
      ) : view === "table" ? (
        <MediaTable media={media ?? []} />
      ) : (
        <PointsMap points={(media ?? []).map((m: any) => ({ id: m.id, title: m.caption ?? m.site_name ?? "Imagen", lat: m.lat, lng: m.lng }))} fallback={city} />
      )}
    </div>
  );
}

const SITE_KIND_ORDER: Record<Site["kind"], number> = { place: 0, hotel: 1, restaurant: 2 };

function SitesTable({ sites }: { sites: Site[] }) {
  if (!sites.length) return <Empty text="No hay sitios registrados en esta ciudad." />;
  const orderedSites = [...sites].sort((a, b) => SITE_KIND_ORDER[a.kind] - SITE_KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm [&>thead>tr>th:first-child]:w-10 [&>thead>tr>th:first-child]:p-1.5 [&>thead>tr>th:first-child]:text-transparent">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr><th className="p-3">Tipo</th><th className="p-3">Nombre</th><th className="p-3">Dirección</th></tr>
        </thead>
        <tbody>
          {orderedSites.map((s) => (
            <tr key={`${s.kind}:${s.id}`} className="border-t border-border/60 hover:bg-secondary/40">
              <td className="w-10 p-1.5 text-right">
                <a
                  href={s.google_maps_url ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name)}`}
                  target="_blank"
                  rel="noreferrer"
                  title={`Abrir ${SITE_KIND_LABEL[s.kind]} en Google Maps`}
                  aria-label={`Abrir ${SITE_KIND_LABEL[s.kind]} ${s.name}`}
                  className="inline-flex items-center justify-center rounded-md p-1.5 text-primary transition hover:bg-secondary"
                >
                  {s.kind === "place" ? <Landmark className="h-4 w-4" /> : s.kind === "hotel" ? <Hotel className="h-4 w-4" /> : <UtensilsCrossed className="h-4 w-4" />}
                </a>
              </td>
              <td className="p-3 font-medium">{s.name}</td>
              <td className="p-3 text-muted-foreground">{s.address ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MediaTable({ media }: { media: any[] }) {
  if (!media.length) return <Empty text="No hay imágenes ni publicaciones en esta ciudad." />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm [&>thead>tr>th:nth-child(2)]:hidden">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr><th className="p-3">Vista previa</th><th className="p-3">Tipo</th><th className="p-3">Descripción</th><th className="p-3">Ubicación</th><th className="p-3">Fecha</th></tr>
        </thead>
        <tbody>
          {media.map((m) => (
            <tr key={`${m.kind}:${m.id}`} className="border-t border-border/60 align-top hover:bg-secondary/40">
              <td className="p-3">
                {m.kind === "photo" ? (
                  <div className="h-16 w-16 overflow-hidden rounded-md bg-secondary">
                    <HeicImage storagePath={m.storage_path} alt={m.caption ?? ""} className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" /> Ver post
                  </a>
                )}
              </td>
              <td className="p-3">{m.caption ?? "-"}</td>
              <td className="p-3 text-muted-foreground">{[m.site_name, m.city_name].filter(Boolean).join(" · ") || "—"}</td>
              <td className="p-3 text-muted-foreground">{m.taken_at ? new Date(m.taken_at).toLocaleDateString() : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoutesList({ routes, city }: { routes: CityRoute[]; city: any }) {
  if (!routes.length) return <Empty text="No hay rutas registradas en esta ciudad." />;
  return (
    <div className="space-y-6">
      {routes.map((route) => {
        const points = route.days
          .flatMap((day) => day.stops)
          .map((stop) => stop.target)
          .filter((target) => target?.lat != null && target?.lng != null)
          .map((target: any) => ({ id: target.id, title: target.name, lat: Number(target.lat), lng: Number(target.lng) }));
        return (
          <section key={route.id} id={`route-${route.id}`} className="space-y-3">
            <a
              href={`/cities/${city?.id ?? ""}?tab=routes#route-${route.id}`}
              className="inline-flex items-center gap-2 font-display text-xl font-semibold text-primary hover:underline"
            >
              <RouteIcon className="h-5 w-5" /> {route.title}
            </a>
            {points.length > 0 ? <PointsMap points={points} fallback={city} /> : <Empty text="Esta ruta no tiene lugares geolocalizados." />}
          </section>
        );
      })}
    </div>
  );
}

function PointsMap({ points, fallback, connectPoints = true }: { points: Array<{ id: string; title: string; lat: number | null; lng: number | null }>; fallback: any; connectPoints?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!hasMapsKey) { setError("Falta la clave de Google Maps."); return; }
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const center = fallback?.lat != null ? { lat: Number(fallback.lat), lng: Number(fallback.lng) } : { lat: 40, lng: 0 };
        const map = new g.maps.Map(ref.current, { zoom: 12, center, mapTypeControl: false, streetViewControl: false });
        const bounds = new g.maps.LatLngBounds();
        points.filter((p) => p.lat != null && p.lng != null).forEach((p) => {
          const pos = { lat: Number(p.lat), lng: Number(p.lng) };
          new g.maps.Marker({ map, position: pos, title: p.title });
          bounds.extend(pos);
        });
        if (connectPoints && points.length > 1) {
          new g.maps.Polyline({
            map,
            path: points.filter((p) => p.lat != null && p.lng != null).map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) })),
            strokeOpacity: 0,
            icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, scale: 3 }, offset: "0", repeat: "14px" }],
          });
        }
        if (!bounds.isEmpty()) map.fitBounds(bounds);
      })
      .catch((e) => setError(e.message));
    return () => { cancelled = true; };
  }, [points, fallback, connectPoints]);
  if (error) return <Empty text={error} />;
  return <div ref={ref} className="h-[70vh] w-full overflow-hidden rounded-2xl border border-border" />;
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">{text}</div>;
}
