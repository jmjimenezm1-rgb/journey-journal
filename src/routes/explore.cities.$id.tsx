import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { InstagramEmbeds } from "@/components/InstagramEmbeds";
import { MediaLightboxGrid } from "@/components/MediaViewer";
import { CopyPublicButton } from "@/components/CopyPublicButton";
import { CityRoutesSection } from "@/components/city-routes/CityRoutesSection";
import { fetchCityRoutes } from "@/lib/city-routes";
import { AIManagerProvider } from "@/lib/ai-manager/store";
import { ArrowLeft, ExternalLink, Link as LinkIcon, MapPin, Phone, Sun, Coins, Languages, Clock, Star, Globe2, Utensils, Hotel as HotelIcon, Landmark } from "lucide-react";
import { groupByRelevance } from "@/lib/relevance";
import { PlaceMediaPreview } from "@/components/PlaceMediaPreview";
import { placeCategoryLabel } from "@/lib/place-categories";
import { restaurantCategoryLabel } from "@/lib/restaurant-categories";

export const Route = createFileRoute("/explore/cities/$id")({
  head: () => ({ meta: [{ title: "Ciudad · Atlas" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    placeId: typeof s.placeId === "string" ? s.placeId : undefined,
  }),
  ssr: false,
  component: PublicCityDetail,
});

function Rating({ value }: { value: number | null }) {
  if (!value) return null;
  return (
    <span className="flex items-center gap-0.5 text-amber-accent">
      {Array.from({ length: value }).map((_, i) => <Star key={i} className="h-3.5 w-3.5 fill-current" />)}
    </span>
  );
}

function PublicCityDetail() {
  const { id } = Route.useParams();

  const { data: city, isLoading, isError: cityLoadError } = useQuery({
    queryKey: ["public-city", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cities")
        .select("id,user_id,name,country,description,best_season,currency,language,recommended_days,cover_url,relevance,visibility,created_at,copied_from_city_id,lat,lng,address,climate,cost_level,google_maps_url,google_place_id,google_rating,phone,website,dias")
        .eq("id", id)
        .eq("visibility", "public")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: places = [], error: placesError } = useQuery({
    queryKey: ["public-city-places", id],
    enabled: Boolean(city),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("places")
        .select("id,name,description,address,city_id,trip_id,lat,lng,category,categoria,cover_url,relevance,rating,visited,visibility,google_rating,google_maps_url,google_place_id,phone,website,motivo_visita,duracion_estimada_min,coste_estimado,horario_visita,prioridad,dia_recomendado,requiere_reserva,copied_from_place_id,created_at,user_id")
        .eq("city_id", id)
        .eq("visibility", "public");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: siteMediaIds = new Set<string>() } = useQuery({
    queryKey: ["public-city-site-media-ids", id],
    enabled: Boolean(city),
    queryFn: async () => {
      const [photosResult, postsResult] = await Promise.all([
        supabase.from("photos").select("site_id").eq("city_id", id).eq("visibility", "public").not("site_id", "is", null),
        supabase.from("instagram_embeds").select("site_id").eq("city_id", id).eq("visibility", "public").not("site_id", "is", null),
      ]);
      if (photosResult.error) throw photosResult.error;
      if (postsResult.error) throw postsResult.error;
      return new Set(
        [...(photosResult.data ?? []), ...(postsResult.data ?? [])]
          .map((media) => media.site_id)
          .filter((siteId): siteId is string => Boolean(siteId)),
      );
    },
  });
  const { data: restaurants = [], error: restaurantsError } = useQuery({
    queryKey: ["public-city-restaurants", id],
    enabled: Boolean(city),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("restaurants")
        .select("id,name,description,address,city_id,trip_id,lat,lng,relevance,rating,visited,visibility,google_rating,google_maps_url,google_place_id,phone,website,motivo_visita,coste_estimado,horario,notes,cuisine,price_level,created_at,user_id")
        .eq("city_id", id)
        .eq("visibility", "public");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: hotels = [], error: hotelsError } = useQuery({
    queryKey: ["public-city-hotels", id],
    enabled: Boolean(city),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hotels")
        .select("id,name,address,city_id,trip_id,lat,lng,relevance,rating,visited,visibility,google_rating,google_maps_url,google_place_id,phone,website,notes,price,numero_noches,check_in,check_out,booking_url,estado_reserva,created_at,user_id")
        .eq("city_id", id)
        .eq("visibility", "public");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: photos } = useQuery({
    queryKey: ["public-city-photos", id],
    enabled: Boolean(city),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("photos")
        .select("id,storage_path,url,caption,created_at,is_cover,is_favorite,city_id,site_id,site_type")
        .eq("city_id", id)
        .eq("visibility", "public")
        .limit(12);
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: routes } = useQuery({
    queryKey: ["public-city-routes", id],
    enabled: Boolean(city),
    queryFn: () => fetchCityRoutes(id),
  });
  const { data: placeMediaSettings } = useQuery({
    queryKey: ["place-media-settings"],
    enabled: Boolean(city),
    queryFn: async () => (await (supabase.from("home_media_settings") as any).select("show_place_photos,show_place_posts").eq("id", true).maybeSingle()).data,
  });

  if (isLoading) return <div className="min-h-screen bg-background"><SiteHeader /><p className="container mx-auto px-6 pt-32 text-muted-foreground">Cargando…</p></div>;
  if (cityLoadError) return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container mx-auto px-6 pt-32 text-center">
        <p className="text-destructive">No se ha podido cargar esta ciudad. Comprueba la conexión e inténtalo de nuevo.</p>
        <Link to="/explore/cities" className="mt-4 inline-block text-primary underline">Ver ciudades públicas</Link>
      </div>
    </div>
  );
  if (!city) return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="container mx-auto px-6 pt-32 text-center">
        <p className="text-muted-foreground">Esta ciudad no existe o no es pública.</p>
        <Link to="/explore/cities" className="mt-4 inline-block text-primary underline">Ver ciudades públicas</Link>
      </div>
    </div>
  );

  const siteLoadError = placesError || restaurantsError || hotelsError;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="bg-ink">
        <div className="container mx-auto px-6 pb-12 pt-28">
          <Link to="/explore/cities" className="inline-flex items-center gap-2 text-sm text-cream/80 hover:text-cream">
            <ArrowLeft className="h-4 w-4" /> Volver a ciudades
          </Link>
          <p className="mt-6 text-xs uppercase tracking-[0.2em] text-accent">{city.country}</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">{city.name}</h1>
        </div>
      </div>
      <main className="container mx-auto px-6 py-12">
        {siteLoadError && (
          <p className="mb-6 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            No se han podido cargar todos los lugares de esta ciudad. Inténtalo de nuevo.
          </p>
        )}
        {city.description && <p className="mb-6 max-w-3xl leading-relaxed text-foreground/85">{city.description}</p>}
        <div className="mb-8 grid grid-cols-2 gap-3 text-sm text-muted-foreground md:grid-cols-4">
          {city.best_season && <span className="flex items-center gap-1.5"><Sun className="h-4 w-4" />{city.best_season}</span>}
          {city.currency && <span className="flex items-center gap-1.5"><Coins className="h-4 w-4" />{city.currency}</span>}
          {city.language && <span className="flex items-center gap-1.5"><Languages className="h-4 w-4" />{city.language}</span>}
          {city.recommended_days && <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" />{city.recommended_days} días</span>}
        </div>

        <div className="mb-10 flex flex-wrap justify-end gap-3">
          <CopyPublicButton kind="city" id={id} />
          <Link to="/explore/map" search={{ city: id } as any} className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-accent">
            <Globe2 className="h-4 w-4" /> Ver lugares en el mapa
          </Link>
        </div>

          <Section title="Lugares" icon={<Landmark className="h-5 w-5" />} items={places ?? []} photoIds={siteMediaIds} onOpenPlace={(place) => ({ to: "/explore/essential-places", search: { placeId: place.id, cityId: id } })} mediaPreview={{ showPhotos: placeMediaSettings?.show_place_photos !== false, showPosts: placeMediaSettings?.show_place_posts !== false }} render={(p: any) => (
          <>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{placeCategoryLabel(p.category)}</p>
            {p.description && <p className="mt-2 text-sm text-foreground/80">{p.description}</p>}
            {p.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{p.address}</p>}
            <GoogleMeta item={p} />
          </>
        )} />

        <Section title="Restaurantes" onOpenPlace={(r) => ({ to: "/explore/essential-places", search: { placeId: r.id, cityId: id, siteType: "restaurant" } })} icon={<Utensils className="h-5 w-5" />} items={restaurants ?? []} photoIds={siteMediaIds} mediaPreview={{ siteType: "restaurant", showPhotos: placeMediaSettings?.show_place_photos !== false, showPosts: placeMediaSettings?.show_place_posts !== false }} render={(r: any) => (
          <>
            <p className="text-xs text-muted-foreground">{[restaurantCategoryLabel(r.cuisine), r.price_level].filter(Boolean).join(" · ")}</p>
            {r.notes && <p className="mt-2 text-sm text-foreground/80">{r.notes}</p>}
            {r.address && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{r.address}</p>}
            <GoogleMeta item={r} />
          </>
        )} />

        <Section title="Hoteles" onOpenPlace={(h) => ({ to: "/explore/essential-places", search: { placeId: h.id, cityId: id, siteType: "hotel" } })} icon={<HotelIcon className="h-5 w-5" />} items={hotels ?? []} photoIds={siteMediaIds} mediaPreview={{ siteType: "hotel", showPhotos: placeMediaSettings?.show_place_photos !== false, showPosts: placeMediaSettings?.show_place_posts !== false }} render={(h: any) => (
          <>
            {h.address && <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{h.address}</p>}
            {h.notes && <p className="mt-2 text-sm text-foreground/80">{h.notes}</p>}
            <GoogleMeta item={h} />
          </>
        )} />

        {photos && photos.length > 1 && (
          <section className="mt-10">
            <h2 className="mb-4 font-display text-2xl font-semibold">Fotografías</h2>
            <MediaLightboxGrid items={photos.map((p: any) => ({ id: p.id, kind: "photo" as const, storage_path: p.storage_path, caption: p.caption }))} />
          </section>
        )}

        <div className="mt-10">
          <InstagramEmbeds cityId={id} canEdit={false} hideEmptyMessage />
        </div>

        {routes && routes.length > 0 && <section className="mt-10">
          <h2 className="mb-4 font-display text-2xl font-semibold">Rutas</h2>
          <AIManagerProvider>
            <CityRoutesSection cityId={id} cityName={city.name} country={city.country} canEdit={false} hideEmptyMessage />
          </AIManagerProvider>
        </section>}
      </main>
    </div>
  );
}

function GoogleMeta({ item }: { item: any }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {item.google_rating != null && Number.isFinite(Number(item.google_rating)) && (
        <span className="text-amber-accent">★ {Number(item.google_rating).toFixed(1)} Google</span>
      )}
      {item.phone && (
        <span className="inline-flex items-center gap-1">
          <Phone className="h-3 w-3" />
          {item.phone}
        </span>
      )}
      {item.website && (
        <a href={item.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
          <LinkIcon className="h-3 w-3" /> Web
        </a>
      )}
      {item.google_maps_url && (
        <a href={item.google_maps_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
          <ExternalLink className="h-3 w-3" /> Google Maps
        </a>
      )}
    </div>
  );
}

function Section({ title, icon, items, render, mediaPreview, photoIds, onOpenPlace }: { title: string; icon: React.ReactNode; items: any[]; render: (item: any) => React.ReactNode; mediaPreview?: { siteType?: "place" | "restaurant" | "hotel"; showPhotos: boolean; showPosts: boolean }; photoIds?: Set<string>; onOpenPlace?: (item: any) => { to: string; search: Record<string, unknown> } }) {
  if (!items || items.length === 0) return null;
  const groups = groupByRelevance(items).map((group) => ({
    ...group,
    items: group.items
      .map((item: any, index: number) => ({ item, index }))
      .sort((a, b) => Number(photoIds?.has(b.item.id)) - Number(photoIds?.has(a.item.id)) || a.index - b.index)
      .map(({ item }) => item),
  }));
  return (
    <section className="mt-10">
      <h2 className="mb-4 flex items-center gap-2 font-display text-2xl font-semibold">{icon}{title}</h2>
      <div className="space-y-6">
        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {g.items.map((it: any) => (
                <article key={it.id} className="rounded-xl border border-border bg-card p-5 shadow-soft">
                  {mediaPreview && <PlaceMediaPreview placeId={it.id} siteType={mediaPreview.siteType} showPhotos={mediaPreview.showPhotos} showPosts={mediaPreview.showPosts} publicOnly />}
                  <div className="flex items-start justify-between gap-2">
                    {onOpenPlace ? <Link to={onOpenPlace(it).to as any} search={onOpenPlace(it).search as any} className="font-display text-lg font-semibold text-primary hover:underline">{it.name}</Link> : <h4 className="font-display text-lg font-semibold">{it.name}</h4>}
                    <Rating value={it.rating ?? null} />
                  </div>
                  {render(it)}
                </article>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
