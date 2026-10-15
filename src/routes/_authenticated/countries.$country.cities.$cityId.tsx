import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { IconAction } from "@/components/IconAction";
import { HeicImage } from "@/components/HeicImage";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Table2,
  Map as MapIcon,
  ArrowLeft,
  Landmark,
  Images,
  Hotel,
  UtensilsCrossed,
  Route as RouteIcon,
  Maximize2,
  Minimize2,
  Instagram,
} from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import { fetchSites, SITE_KIND_LABEL, type Site } from "@/lib/sites";
import { fetchCityRoutes, type CityRoute } from "@/lib/city-routes";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/_authenticated/countries/$country/cities/$cityId")({
  head: ({ params }) => ({
    meta: [
      { title: `Ciudad · ${params.country} · Atlas` },
      {
        name: "description",
        content: `Sitios, fotografías y publicaciones registradas en esta ciudad de ${params.country}.`,
      },
      { property: "og:title", content: `Ciudad · ${params.country} · Atlas` },
      {
        property: "og:description",
        content: `Sitios e imágenes de la ciudad en ${params.country}.`,
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    tab: s.tab === "media" || s.tab === "routes" ? s.tab : "sites",
    view: s.view === "map" ? "map" : "table",
  }),
  component: () => {
    const params = Route.useParams();
    const search = Route.useSearch();
    return (
      <CountryCityDetail
        {...params}
        tab={search.tab as "sites" | "media" | "routes"}
        view={search.view as "table" | "map"}
      />
    );
  },
});

export function CountryCityDetail({
  publicMode = false,
  country: countryProp,
  cityId: cityIdProp,
  tab: tabProp = "sites",
  view: viewProp = "table",
}: {
  publicMode?: boolean;
  country?: string;
  cityId?: string;
  tab?: "sites" | "media" | "routes";
  view?: "table" | "map";
} = {}) {
  const fallbackParams = useParams({ strict: false }) as {
    country?: string;
    cityId?: string;
  };
  const country = countryProp ?? fallbackParams.country ?? "";
  const cityId = cityIdProp ?? fallbackParams.cityId ?? "";
  const tab = tabProp;
  const view = viewProp;

  console.log("CITY DETAIL", {
    country,
    cityId,
    tab,
    url: window.location.href,
  });

  const navigate = useNavigate();
  const [selectedMedia, setSelectedMedia] = useState<any | null>(null);
  const [selectedSite, setSelectedSite] = useState<Site | null>(null);

  const { data: city } = useQuery({
    queryKey: ["cc-city", cityId, publicMode],
    queryFn: async () => {
      let query = supabase.from("cities").select("id,name,country,lat,lng").eq("id", cityId);
      if (publicMode) query = query.eq("visibility", "public");
      return (await query.maybeSingle()).data;
    },
  });

  console.log("CITY ID =", cityId);

  const { data: sites } = useQuery({
    queryKey: ["cc-sites", cityId, publicMode],
    queryFn: () => fetchSites([cityId], undefined, publicMode),
  });

  const { data: media } = useQuery({
    queryKey: ["cc-media", cityId, publicMode],
    queryFn: async () => {
      let photosQuery = supabase
        .from("photos")
        .select("id,caption,storage_path,lat,lng,site_id,site_type,site_name,city_name,taken_at")
        .eq("city_id", cityId);
      let embedsQuery = supabase
        .from("instagram_embeds")
        .select("id,caption,url,site_id,site_type,site_name,city_name,taken_at")
        .eq("city_id", cityId);
      if (publicMode) {
        photosQuery = photosQuery.eq("visibility", "public");
        embedsQuery = embedsQuery.eq("visibility", "public");
      }
      const [photos, embeds] = await Promise.all([photosQuery, embedsQuery]);
      return [
        ...((photos.data ?? []) as any[]).map((p) => ({ ...p, kind: "photo" as const })),
        ...((embeds.data ?? []) as any[]).map((e) => ({
          ...e,
          kind: "instagram" as const,
          lat: null,
          lng: null,
        })),
      ];
    },
  });

  const { data: routes } = useQuery({
    queryKey: ["cc-routes", cityId],
    queryFn: () => fetchCityRoutes(cityId, publicMode),
  });

  const setTab = (next: "sites" | "media" | "routes") =>
    navigate({
      to: (publicMode
        ? "/explore/countries/$country/cities/$cityId"
        : "/countries/$country/cities/$cityId") as any,
      params: { country, cityId },
      search: { tab: next, view },
    });

  const setView = (next: "table" | "map") =>
    navigate({
      to: (publicMode
        ? "/explore/countries/$country/cities/$cityId"
        : "/countries/$country/cities/$cityId") as any,
      params: { country, cityId },
      search: { tab, view: next },
      replace: true,
    });

  const siteByMedia = useMemo(() => {
    const byKey = new Map<string, Site>();
    const byId = new Map<string, Site>();
    (sites ?? []).forEach((site) => {
      byKey.set(`${site.kind}:${site.id}`, site);
      byId.set(site.id, site);
    });
    return (item: any) =>
      item.site_id
        ? (byKey.get(`${item.site_type ?? "place"}:${item.site_id}`) ?? byId.get(item.site_id))
        : undefined;
  }, [sites]);
  const mediaWithSites = useMemo(
    () => (media ?? []).map((item: any) => ({ ...item, site: siteByMedia(item) })),
    [media, siteByMedia],
  );
  const mediaMapPoints = useMemo(() => {
    const grouped = new Map<
      string,
      {
        id: string;
        title: string;
        lat: number;
        lng: number;
        mediaIds: string[];
        mediaCount: number;
      }
    >();
    mediaWithSites.forEach((item: any) => {
      const site = item.site;
      const hasSiteCoordinates = site?.lat != null && site?.lng != null;
      const hasCityCoordinates = city?.lat != null && city?.lng != null;
      if (!hasSiteCoordinates && !hasCityCoordinates) return;
      const fallbackCity = city;
      if (!hasSiteCoordinates && !fallbackCity) return;
      const key = hasSiteCoordinates ? site.kind + ":" + site.id : "city:" + fallbackCity?.id;
      const point = grouped.get(key) ?? {
        id: key,
        title: hasSiteCoordinates ? site.name : (fallbackCity?.name ?? "Ciudad"),
        lat: hasSiteCoordinates ? Number(site.lat) : Number(fallbackCity?.lat),
        lng: hasSiteCoordinates ? Number(site.lng) : Number(fallbackCity?.lng),
        mediaIds: [] as string[],
        mediaCount: 0,
      };
      point.mediaIds.push(item.kind + ":" + item.id);
      point.mediaCount += 1;
      grouped.set(key, point);
    });
    return [...grouped.values()];
  }, [mediaWithSites, city]);

  return (
    <div className="container mx-auto space-y-6 px-6 pb-8 pt-0">
      <Link
        to={(publicMode ? "/explore/countries/$country" : "/countries/$country") as any}
        params={{ country }}
        search={{ countryTab: "cities", view } as any}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> {country}
      </Link>

      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-3xl font-bold">{city?.name ?? "Ciudad"}</h1>
          <p className="text-sm text-muted-foreground">
            {(sites ?? []).length} sitios · {(media ?? []).length} imágenes y posts
          </p>
        </div>
        <div className="inline-flex shrink-0 rounded-md border border-input p-0.5">
          <IconAction
            icon={Table2}
            label="Vista tabla"
            labelFrom="lg"
            variant="ghost"
            active={view === "table"}
            onClick={() => setView("table")}
            className={view === "table" ? "bg-secondary text-foreground" : ""}
          />
          <IconAction
            icon={MapIcon}
            label="Vista mapa"
            labelFrom="lg"
            variant="ghost"
            active={view === "map"}
            onClick={() => setView("map")}
            className={view === "map" ? "bg-secondary text-foreground" : ""}
          />
        </div>
      </header>

      <div className="inline-flex rounded-md border border-input p-0.5">
        <IconAction
          icon={Landmark}
          label="Sitios"
          labelFrom="lg"
          variant="ghost"
          active={tab === "sites"}
          onClick={() => setTab("sites")}
          className={tab === "sites" ? "bg-secondary text-foreground" : ""}
        />
        <IconAction
          icon={Images}
          label="Imágenes y posts"
          labelFrom="lg"
          variant="ghost"
          active={tab === "media"}
          onClick={() => setTab("media")}
          className={tab === "media" ? "bg-secondary text-foreground" : ""}
        />
        {(routes ?? []).length > 0 && (
          <IconAction
            icon={RouteIcon}
            label="Rutas"
            labelFrom="lg"
            variant="ghost"
            active={tab === "routes"}
            onClick={() => setTab("routes")}
            className={tab === "routes" ? "bg-secondary text-foreground" : ""}
          />
        )}
      </div>

      {tab === "routes" ? (
        <RoutesList routes={routes ?? []} city={city} publicMode={publicMode} />
      ) : tab === "sites" ? (
        view === "table" ? (
          <SitesTable
            sites={sites ?? []}
            cityId={cityId}
            onOpenSite={setSelectedSite}
            publicMode={publicMode}
          />
        ) : (
          <PointsMap
            points={(sites ?? []).map((s) => ({
              id: s.id,
              title: `${SITE_KIND_LABEL[s.kind]} · ${s.name}`,
              lat: s.lat,
              lng: s.lng,
            }))}
            fallback={city}
            connectPoints={false}
          />
        )
      ) : view === "table" ? (
        <MediaTable media={mediaWithSites} onOpenMedia={setSelectedMedia} />
      ) : (
        <PointsMap
          points={mediaMapPoints}
          fallback={city}
          connectPoints={false}
          onPointMediaSelect={(mediaId) => {
            const item = mediaWithSites.find(
              (mediaItem: any) => mediaItem.kind + ":" + mediaItem.id === mediaId,
            );
            if (item) setSelectedMedia(item);
          }}
        />
      )}
      <MediaViewer media={selectedMedia} onClose={() => setSelectedMedia(null)} />
      {selectedSite && selectedSite.kind !== "place" && (
        <EssentialPlacesPage
          publicMode={publicMode}
          initialPlaceId={selectedSite.id}
          initialCityId={cityId}
          initialSiteType={selectedSite.kind}
          onInitialClose={() => setSelectedSite(null)}
        />
      )}
    </div>
  );
}

const SITE_KIND_ORDER: Record<Site["kind"], number> = { place: 0, hotel: 1, restaurant: 2 };

function SitesTable({
  sites,
  cityId,
  onOpenSite,
  publicMode = false,
}: {
  sites: Site[];
  cityId: string;
  onOpenSite: (site: Site) => void;
  publicMode?: boolean;
}) {
  const navigate = useNavigate();
  if (!sites.length) return <Empty text="No hay sitios registrados en esta ciudad." />;
  const orderedSites = [...sites].sort(
    (a, b) => SITE_KIND_ORDER[a.kind] - SITE_KIND_ORDER[b.kind] || a.name.localeCompare(b.name),
  );
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm [&>thead>tr>th:first-child]:w-10 [&>thead>tr>th:first-child]:p-1.5 [&>thead>tr>th:first-child]:text-transparent">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="p-3">Tipo</th>
            <th className="p-3">Nombre</th>
            <th className="p-3">Dirección</th>
          </tr>
        </thead>
        <tbody>
          {orderedSites.map((s) => (
            <tr
              key={`${s.kind}:${s.id}`}
              className="border-t border-border/60 hover:bg-secondary/40"
            >
              <td className="w-10 p-1.5 text-right">
                <a
                  href={
                    s.google_maps_url ??
                    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  title={`Abrir ${SITE_KIND_LABEL[s.kind]} en Google Maps`}
                  aria-label={`Abrir ${SITE_KIND_LABEL[s.kind]} ${s.name}`}
                  className="inline-flex items-center justify-center rounded-md p-1.5 text-primary transition hover:bg-secondary"
                >
                  {s.kind === "place" ? (
                    <Landmark className="h-4 w-4" />
                  ) : s.kind === "hotel" ? (
                    <Hotel className="h-4 w-4" />
                  ) : (
                    <UtensilsCrossed className="h-4 w-4" />
                  )}
                </a>
              </td>
              <td className="p-3 font-medium">
                <button
                  type="button"
                  onClick={() =>
                    s.kind === "place"
                      ? void navigate({
                          to: (publicMode
                            ? "/explore/essential-places"
                            : "/essential-places") as any,
                          search: { placeId: s.id, cityId },
                        })
                      : onOpenSite(s)
                  }
                  className="text-left text-primary hover:underline"
                >
                  {s.name}
                </button>
              </td>
              <td className="p-3 text-muted-foreground">{s.address ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MediaTable({ media, onOpenMedia }: { media: any[]; onOpenMedia: (media: any) => void }) {
  if (!media.length) return <Empty text="No hay imágenes ni publicaciones en esta ciudad." />;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="p-3">Vista previa</th>
            <th className="p-3">Lugar</th>
            <th className="p-3">Descripción</th>
            <th className="p-3">Ubicación</th>
            <th className="p-3">Fecha</th>
          </tr>
        </thead>
        <tbody>
          {media.map((m) => (
            <tr
              key={`${m.kind}:${m.id}`}
              onClick={() => onOpenMedia(m)}
              className="cursor-pointer border-t border-border/60 align-top hover:bg-secondary/40"
            >
              <td className="p-3">
                {m.kind === "photo" ? (
                  <div className="h-16 w-16 overflow-hidden rounded-md bg-secondary">
                    <HeicImage
                      storagePath={m.storage_path}
                      alt={m.caption ?? ""}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="relative inline-flex h-16 w-16 items-center justify-center overflow-hidden rounded-md bg-secondary text-[10px] font-medium text-primary">
                    <Instagram className="absolute h-10 w-10 text-primary/20" aria-hidden="true" />
                    <span className="relative z-10 rounded bg-background/70 px-1 py-0.5">
                      Ver foto
                    </span>
                  </div>
                )}
              </td>
              <td className="p-3 font-medium">{m.site?.name ?? m.site_name ?? "Sin lugar"}</td>
              <td className="p-3">{m.caption ?? "-"}</td>
              <td className="p-3 text-muted-foreground">
                {[m.site_name, m.city_name].filter(Boolean).join(" · ") || "—"}
              </td>
              <td className="p-3 text-muted-foreground">
                {m.taken_at ? new Date(m.taken_at).toLocaleDateString() : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MediaViewer({ media, onClose }: { media: any | null; onClose: () => void }) {
  const postUrl =
    media?.kind === "instagram" && media.url ? `${String(media.url).replace(/\/$/, "")}/embed` : "";
  return (
    <Dialog
      open={Boolean(media)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex h-[92vh] w-[96vw] max-w-6xl flex-col overflow-hidden p-2 sm:p-4">
        <DialogTitle className="sr-only">{media?.caption ?? "Visor de imagen"}</DialogTitle>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-md bg-black/5">
          {media?.kind === "photo" && media.storage_path ? (
            <HeicImage
              storagePath={media.storage_path}
              alt={media.caption ?? "Fotografía"}
              className="max-h-full max-w-full object-contain"
            />
          ) : media?.kind === "instagram" && postUrl ? (
            <iframe
              src={postUrl}
              title={media.caption ?? "Post de Instagram"}
              loading="eager"
              scrolling="yes"
              className="h-full min-h-[520px] w-full border-0 bg-white"
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RoutesList({
  routes,
  city,
  publicMode = false,
}: {
  routes: CityRoute[];
  city: any;
  publicMode?: boolean;
}) {
  if (!routes.length) return <Empty text="No hay rutas registradas en esta ciudad." />;
  return (
    <div className="space-y-6">
      {routes.map((route) => {
        const points = route.days
          .flatMap((day) => day.stops)
          .map((stop) => stop.target)
          .filter((target) => target?.lat != null && target?.lng != null)
          .map((target: any) => ({
            id: target.id,
            title: target.name,
            lat: Number(target.lat),
            lng: Number(target.lng),
          }));
        return (
          <section key={route.id} id={`route-${route.id}`} className="space-y-3">
            <a
              href={`${publicMode ? "/explore/cities" : "/cities"}/${city?.id ?? ""}?tab=routes#route-${route.id}`}
              className="inline-flex items-center gap-2 font-display text-xl font-semibold text-primary hover:underline"
            >
              <RouteIcon className="h-5 w-5" /> {route.title}
            </a>
            {points.length > 0 ? (
              <PointsMap points={points} fallback={city} />
            ) : (
              <Empty text="Esta ruta no tiene lugares geolocalizados." />
            )}
          </section>
        );
      })}
    </div>
  );
}

function PointsMap({
  points,
  fallback,
  connectPoints = true,
  onPointMediaSelect,
}: {
  points: Array<{
    id: string;
    title: string;
    lat: number | null;
    lng: number | null;
    mediaIds?: string[];
    mediaCount?: number;
  }>;
  fallback: any;
  connectPoints?: boolean;
  onPointMediaSelect?: (mediaId: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    if (!hasMapsKey) {
      setError("Falta la clave de Google Maps.");
      return;
    }
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const center =
          fallback?.lat != null
            ? { lat: Number(fallback.lat), lng: Number(fallback.lng) }
            : { lat: 40, lng: 0 };
        const map = new g.maps.Map(ref.current, {
          zoom: 12,
          center,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        (ref.current as any).__atlasMap = map;
        const bounds = new g.maps.LatLngBounds();
        const infoWindow = new g.maps.InfoWindow();
        points
          .filter((p) => p.lat != null && p.lng != null)
          .forEach((p) => {
            const pos = { lat: Number(p.lat), lng: Number(p.lng) };
            const marker = new g.maps.Marker({
              map,
              position: pos,
              title: p.title,
              label:
                p.mediaCount && p.mediaCount > 1
                  ? { text: String(p.mediaCount), color: "#fff", fontSize: "12px" }
                  : undefined,
            });
            marker.addListener("click", () => {
              const safeTitle = String(p.title).replace(
                /[&<>"']/g,
                (character) =>
                  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
                    character
                  ] ?? character,
              );
              const content = document.createElement("div");
              content.style.padding = "4px 8px";
              const title = document.createElement("div");
              title.textContent = safeTitle;
              title.style.fontWeight = "600";
              if (p.mediaIds?.[0]) {
                title.style.cursor = "pointer";
                title.title = "Abrir la primera imagen";
                title.addEventListener("click", () => onPointMediaSelect?.(p.mediaIds![0]));
              }
              content.appendChild(title);
              if (p.mediaIds?.length) {
                const mediaList = document.createElement("div");
                mediaList.style.display = "flex";
                mediaList.style.gap = "4px";
                mediaList.style.marginTop = "6px";
                p.mediaIds.forEach((mediaId, index) => {
                  const mediaButton = document.createElement("button");
                  mediaButton.type = "button";
                  mediaButton.textContent = String(index + 1);
                  mediaButton.title = `Abrir imagen ${index + 1}`;
                  mediaButton.style.cursor = "pointer";
                  mediaButton.style.border = "1px solid #64748b";
                  mediaButton.style.borderRadius = "4px";
                  mediaButton.style.padding = "2px 7px";
                  mediaButton.addEventListener("click", () => onPointMediaSelect?.(mediaId));
                  mediaList.appendChild(mediaButton);
                });
                content.appendChild(mediaList);
              }
              infoWindow.setContent(content);
              infoWindow.open({ map, anchor: marker });
            });
            bounds.extend(pos);
          });
        if (connectPoints && points.length > 1) {
          new g.maps.Polyline({
            map,
            path: points
              .filter((p) => p.lat != null && p.lng != null)
              .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) })),
            strokeOpacity: 0,
            icons: [
              {
                icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, scale: 3 },
                offset: "0",
                repeat: "14px",
              },
            ],
          });
        }
        if (!bounds.isEmpty()) map.fitBounds(bounds);
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [points, fallback, connectPoints, onPointMediaSelect]);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const map = ref.current && (ref.current as any).__atlasMap;
      if (isFullscreen && map && (window as any).google?.maps?.event)
        (window as any).google.maps.event.trigger(map, "resize");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFullscreen]);
  if (error) return <Empty text={error} />;
  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
      <button
        type="button"
        onClick={() => setIsFullscreen((value) => !value)}
        aria-label={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
        title={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
        className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
      </button>
      <div
        ref={ref}
        className={
          isFullscreen
            ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border sm:h-[calc(100dvh-2rem)]"
            : "h-[70vh] w-full overflow-hidden rounded-2xl border border-border"
        }
      />
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
