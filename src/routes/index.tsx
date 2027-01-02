import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  Globe2,
  Plane,
  Landmark,
  Search,
  Star,
  UtensilsCrossed,
  BedDouble,
  ArrowRight,
  Trophy,
  Layers,
  Footprints,
  Bus,
  Satellite,
  BookOpen,
  Camera,
  MessageCircle,
  Instagram,
  UserRound,
} from "lucide-react";
import { Suspense, lazy, useMemo, useState } from "react";
import heroImg from "@/assets/hero-travel.jpg";
import bgTrips from "@/assets/viajes.jpg";
import bgCities from "@/assets/ciudades.jpg";
import bgMap from "@/assets/paises.jpg";
import bgPlaces from "@/assets/lugares.jpg";
import bgGallery from "@/assets/fotografias.jpg";
import bgPassport from "@/assets/pasaporte.png";
import bgSatellite from "@/assets/satelite.png";
import bgComments from "@/assets/comentarios.png";
import bgCatAeropuerto from "@/assets/categorias/aeropuerto.svg";
import bgCatComercio from "@/assets/categorias/comercio.svg";
import bgCatEstacion from "@/assets/categorias/estacion.svg";
import bgCatMercado from "@/assets/categorias/mercado.svg";
import bgCatMirador from "@/assets/categorias/mirador.svg";
import bgCatMonumento from "@/assets/categorias/monumento.svg";
import bgCatMuseo from "@/assets/categorias/museo.svg";
import bgCatNaturaleza from "@/assets/categorias/naturaleza.svg";
import bgCatOcioNocturno from "@/assets/categorias/ocio-nocturno.svg";
import bgCatOtro from "@/assets/categorias/otro.svg";
import bgCatParque from "@/assets/categorias/parque.svg";
import bgCatPlaya from "@/assets/categorias/playa.svg";
import bgCatTemplos from "@/assets/categorias/templos.svg";
import bgCatZonaArqueologica from "@/assets/categorias/zona-arqueologica.svg";
import bgCatPaseosYPlazas from "@/assets/categorias/paseos-y-plazas.svg";

/** Fondo ilustrado sepia de cada categoría de lugar, para Colecciones. */
const COLLECTION_BACKGROUNDS: Record<string, string> = {
  Aeropuerto: bgCatAeropuerto,
  Comercio: bgCatComercio,
  Estación: bgCatEstacion,
  Mercado: bgCatMercado,
  Mirador: bgCatMirador,
  Monumento: bgCatMonumento,
  Museo: bgCatMuseo,
  Naturaleza: bgCatNaturaleza,
  "Ocio nocturno": bgCatOcioNocturno,
  Otro: bgCatOtro,
  Parque: bgCatParque,
  Playa: bgCatPlaya,
  Templos: bgCatTemplos,
  "Zona arqueológica": bgCatZonaArqueologica,
  "Paseos y plazas": bgCatPaseosYPlazas,
};
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { OriginalHomePage } from "@/components/home/OriginalHomePage";
import { WelcomeGuideButtons } from "@/components/home/WelcomeGuideButtons";
import { countryFlagUrl } from "@/lib/country-flags";
import {
  RESTAURANT_CATEGORIES,
  normalizeRestaurantCategory,
} from "@/lib/restaurant-categories";

// Mapamundi incrustado, en carga diferida para no penalizar el hero.
const HomeWorldMap = lazy(() => import("@/components/home/HomeWorldMap"));
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { getPhotoUrl } from "@/lib/photo-url";
import { resolveCopiedIds } from "@/lib/copied-media";
import { instagramEmbedUrl } from "@/lib/instagram";
import {
  DEFAULT_HOME_SETTINGS,
  fetchHomePageData,
  fetchHomePageSettings,
  resolveHomeTravelerId,
} from "@/lib/home-page";

type FeaturedItem = {
  id: string;
  slot: number;
  content_type: "city" | "trip" | "place" | "photo" | "instagram" | "passport" | "profile";
  content_id: string;
  name: string;
  description?: string | null;
  image?: string | null;
  url?: string | null;
  storagePath?: string | null;
  isPost?: boolean;
  /** Texto para localizar la foto o el post en la galería pública. */
  gallerySearch?: string | null;
};

const FEATURED_LABELS: Record<FeaturedItem["content_type"], string> = {
  trip: "Viaje",
  city: "Ciudad",
  place: "Lugar",
  photo: "Fotografía",
  instagram: "Instagram",
  passport: "Pasaporte digital",
  profile: "Favoritos",
};

const FEATURED_ICONS: Record<FeaturedItem["content_type"], typeof Star> = {
  trip: Plane,
  city: MapPin,
  place: Landmark,
  photo: Camera,
  instagram: Instagram,
  passport: Globe2,
  profile: UserRound,
};

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tu diario de viajes" },
      {
        name: "description",
        content:
          "Organiza países, ciudades, rutas y miles de fotografías en una biblioteca de tus viajes.",
      },
      { property: "og:title", content: "Tu diario de viajes" },
      {
        property: "og:description",
        content:
          "Organiza países, ciudades, rutas y miles de fotografías en una biblioteca de tus viajes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

/**
 * La ruta de inicio elige entre la portada original y la nueva según el
 * parámetro configurado en Admin. Sin acceso a la base de datos (o sin
 * aplicar el script de parámetros) se muestra la nueva, con el resto de
 * valores por defecto.
 */
function Index() {
  const { data: settings, isPending } = useQuery({
    queryKey: ["home-page-settings"],
    queryFn: fetchHomePageSettings,
  });
  if (isPending) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-background" aria-busy="true">
        <img
          src={heroImg}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          width={1920}
          height={1080}
        />
      </div>
    );
  }
  return settings?.version === "original" ? <OriginalHomePage /> : <NewHomePage />;
}

function NewHomePage() {
  const { data: homeSettings = DEFAULT_HOME_SETTINGS } = useQuery({
    queryKey: ["home-page-settings"],
    queryFn: fetchHomePageSettings,
  });
  const { data: homeTravelerId = null } = useQuery({
    queryKey: ["home-page-traveler", homeSettings.allTravelers, homeSettings.travelerUserId],
    queryFn: () => resolveHomeTravelerId(homeSettings),
  });
  const homeDataQuery = useQuery({
    queryKey: ["home-page-data", homeTravelerId, homeSettings.featuredCityIds.join(",")],
    queryFn: () => fetchHomePageData(homeTravelerId, homeSettings.featuredCityIds),
  });
  const homeData = homeDataQuery.data;
  const { data: galleryHeroUrl } = useQuery({
    queryKey: ["home-hero-gallery-photo", homeSettings.heroPhotoId],
    enabled: homeSettings.heroSource === "gallery" && Boolean(homeSettings.heroPhotoId),
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("storage_path,url")
        .eq("id", homeSettings.heroPhotoId!)
        .eq("visibility", "public")
        .maybeSingle();
      if (!data) return null;
      if (data.storage_path) return getPhotoUrl(data.storage_path).catch(() => null);
      return data.url ?? null;
    },
  });
  const heroSrc =
    homeSettings.heroSource === "gallery" && galleryHeroUrl ? galleryHeroUrl : heroImg;
  const darkHome = homeSettings.background === "dark-brown";
  const featuredQuery = useQuery<FeaturedItem[]>({
    queryKey: ["home-featured-content"],
    queryFn: fetchFeaturedItems,
  });

  return (
    <div
      className={
        darkHome
          ? "dark min-h-screen max-w-full overflow-x-clip bg-background text-foreground"
          : "min-h-screen max-w-full overflow-x-clip bg-background text-foreground"
      }
    >
      <SiteHeader brand="Travesías" homeMenu />
      <section className="relative min-h-[92svh] w-full overflow-hidden">
        <img
          src={heroSrc}
          alt="Viajero contemplando un valle al atardecer"
          className="absolute inset-0 h-full w-full object-cover"
          width={1920}
          height={1080}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/60 via-ink/30 to-ink/85" />
        <div className="relative z-10 container mx-auto flex min-h-[92svh] flex-col justify-end px-6 pb-16 pt-28 md:pb-20">
          <p className="mb-4 w-fit rounded-full border border-cream/30 bg-white/5 px-4 py-1 text-xs uppercase tracking-[0.2em] text-cream/90 backdrop-blur">
            Diario de viajes
          </p>
          <h1 className="font-display text-5xl font-bold leading-[1.05] text-cream md:text-7xl lg:text-[5.5rem] max-w-4xl">
            Cada viaje merece <span className="italic text-accent">ser contado</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-cream/85">
            He viajado lo suficiente para saber que uno de los lugares más bonitos del mundo está
            aquí, porque si se sabe mirar, en todos los sitios hay cosas hermosas.
          </p>
          <WelcomeGuideButtons />
          <HomeSearch data={homeData} />
        </div>
      </section>

      <main className="container mx-auto w-full px-3 pb-24 pt-12 sm:px-6 md:pb-32">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-medium uppercase tracking-[0.25em] text-primary">
            Cuaderno digital de nuestros viajeros
          </span>
          <h2 className="mt-4 font-display text-4xl font-bold md:text-5xl">
            Todo lo vivido, en un solo lugar
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            {homeSettings.allTravelers
              ? "Datos públicos de todos los viajeros."
              : "Datos públicos del viajero seleccionado en Admin."}
          </p>
        </div>

        {homeDataQuery.isError ? (
          <SectionError onRetry={() => homeDataQuery.refetch()} />
        ) : (
          <>
            <HomeCounters data={homeData} loading={homeDataQuery.isPending} />
            {homeData && homeData.failures.length > 0 && (
              <p className="mx-auto mt-4 max-w-4xl rounded-xl border border-border bg-secondary/60 px-4 py-3 text-center text-sm text-muted-foreground">
                Algunos datos no se han podido cargar ({homeData.failures.join(", ")}); el resto
                de la portada se muestra con normalidad.
              </p>
            )}
            <HomeFeatured
              items={featuredQuery.data ?? []}
              loading={featuredQuery.isPending}
              error={featuredQuery.isError}
              onRetry={() => featuredQuery.refetch()}
              fallbackTrip={homeData?.favorites.trips[0] ?? null}
              dataLoading={homeDataQuery.isPending}
            />
            <HomeFeaturedCities data={homeData} loading={homeDataQuery.isPending} />
            <HomeWorld data={homeData} loading={homeDataQuery.isPending} />
            <HomeOneDay data={homeData} loading={homeDataQuery.isPending} />
            <HomeFavorites data={homeData} loading={homeDataQuery.isPending} />
            <HomeRankings data={homeData} loading={homeDataQuery.isPending} />
            <HomeOnThisDay data={homeData} loading={homeDataQuery.isPending} />
          </>
        )}
        <HomeAdditionalSections />
      </main>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        Travesías · Diario de viajes y experiencias
      </footer>
    </div>
  );
}

async function fetchFeaturedItems(): Promise<FeaturedItem[]> {
  const { data: selections, error } = await (supabase as any)
    .from("home_featured_content")
    .select("id,slot,content_type,content_id")
    .order("slot");
  if (error) throw error;
  const result = await Promise.all(
    (selections ?? []).map(async (selection: any) => {
      const type = selection.content_type;
      let item: any = null;
      if (type === "trip" || type === "city") {
        const table = type === "trip" ? "trips" : "cities";
        item = (
          await supabase
            .from(table)
            .select("id,name,description,cover_url")
            .eq("id", selection.content_id)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
        if (item && !item.cover_url) {
          const { data: cover } = await supabase
            .from("photos")
            .select("storage_path")
            .eq(type === "trip" ? "trip_id" : "city_id", selection.content_id)
            .eq("visibility", "public")
            .order("is_cover", { ascending: false })
            .order("is_favorite", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (cover?.storage_path) item = { ...item, storage_path: cover.storage_path };
        }
      }
      if (type === "place") {
        item = (
          await supabase
            .from("places")
            .select("id,name,description,city_id,cover_url")
            .eq("id", selection.content_id)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
        if (item) {
          const placeIds = await resolveCopiedIds("places", selection.content_id, "copied_from_place_id");
          const { data: photos } = await supabase
            .from("photos")
            .select("storage_path,caption")
            .eq("site_type", "place")
            .in("site_id", placeIds)
            .eq("visibility", "public")
            .order("is_favorite", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(1);
          if (photos?.[0]?.storage_path)
            item = { ...item, storage_path: photos[0].storage_path, caption: photos[0].caption };
          else if (!item.cover_url) {
            // Sin foto ni portada, el lugar puede mostrar su post de
            // Instagram público, igual que en la portada original.
            const { data: posts } = await supabase
              .from("instagram_embeds")
              .select("url,caption")
              .eq("site_type", "place")
              .in("site_id", placeIds)
              .eq("visibility", "public")
              .order("is_favorite", { ascending: false })
              .order("created_at", { ascending: false })
              .limit(1);
            if (posts?.[0]?.url)
              item = { ...item, url: posts[0].url, caption: posts[0].caption, isPost: true };
          }
        }
      }
      if (type === "photo")
        item = (
          await supabase
            .from("photos")
            .select("id,storage_path,caption,site_name,city_name,country,trip_id")
            .eq("id", selection.content_id)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      if (type === "instagram")
        item = (
          await supabase
            .from("instagram_embeds")
            .select("id,url,caption,site_name,city_name,country,trip_id")
            .eq("id", selection.content_id)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      if (type === "passport" || type === "profile") {
        const profileQuery = (supabase.from("profiles") as any)
          .select("id,display_name,avatar_url,public_passport")
          .eq("id", selection.content_id);
        if (type === "passport") profileQuery.eq("public_passport", true);
        item = (await profileQuery.maybeSingle()).data;
      }
      if (!item) {
        // Un destacado asignado no desaparece en silencio: si su
        // contenido no se puede cargar (ya no es público o no se
        // encuentra), se muestra su tarjeta con la categoría, sin
        // ningún dato del contenido, y la composición sigue siendo
        // la de los destacados asignados.
        return {
          id: selection.id,
          slot: selection.slot,
          content_type: type,
          content_id: selection.content_id,
          name:
            type === "instagram"
              ? ""
              : type === "photo"
                ? "Fotografía destacada"
                : "Contenido destacado",
          description: null,
          image: null,
          url: null,
          storagePath: null,
          isPost: false,
          gallerySearch: null,
        } as FeaturedItem;
      }
      const storagePath = item.storage_path ?? null;
      let image = storagePath
        ? await getPhotoUrl(storagePath).catch(() => null)
        : (item.cover_url ?? item.avatar_url ?? null);
      if (image && !/^https?:\/\//i.test(image)) {
        image = await getPhotoUrl(image).catch(() => null);
      }
      // Sin título propio, una publicación de Instagram (y una
      // fotografía) se titula con el lugar, la ciudad o el nombre
      // del viaje al que está relacionada; nunca con un genérico.
      const clean = (value: unknown) =>
        typeof value === "string" && value.trim() ? value.trim() : null;
      let tripName: string | null = null;
      if (
        (type === "instagram" || type === "photo") &&
        !clean(item.caption) &&
        !clean(item.site_name) &&
        !clean(item.city_name) &&
        item.trip_id
      ) {
        const { data: trip } = await supabase
          .from("trips")
          .select("name")
          .eq("id", item.trip_id)
          .eq("visibility", "public")
          .maybeSingle();
        tripName = clean(trip?.name);
      }
      const name =
        type === "passport"
          ? `Pasaporte digital de ${item.display_name ?? "viajero"}`
          : type === "profile"
            ? `Favoritos de ${item.display_name ?? "viajero"}`
            : (clean(item.name) ??
              clean(item.caption) ??
              clean(item.site_name) ??
              clean(item.city_name) ??
              tripName ??
              (type === "photo" ? "Fotografía destacada" : type === "instagram" ? "" : "Contenido destacado"));
      const detail = [item.site_name, item.city_name, item.country]
        .filter((part: string | null | undefined) => part && part !== name)
        .join(" · ");
      return {
        id: selection.id,
        slot: selection.slot,
        content_type: type,
        content_id: selection.content_id,
        name,
        description:
          item.description ??
          (type === "photo" || type === "instagram" ? detail || null : (item.caption ?? null)),
        image,
        url: item.url ?? null,
        storagePath,
        isPost: type === "instagram" || Boolean(item.isPost),
        gallerySearch:
          type === "photo" || type === "instagram"
            ? (item.caption ?? item.site_name ?? item.city_name ?? null)
            : null,
      } as FeaturedItem;
    }),
  );
  return result.filter(Boolean) as FeaturedItem[];
}

type HomeData = Awaited<ReturnType<typeof fetchHomePageData>>;

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mb-6">
      <span className="text-xs font-medium uppercase tracking-[0.25em] text-primary">{eyebrow}</span>
      <h2 className="mt-2 font-display text-3xl font-bold md:text-4xl">{title}</h2>
      {text && <p className="mt-2 max-w-2xl text-muted-foreground">{text}</p>}
    </div>
  );
}

function SectionSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="animate-pulse rounded-2xl border border-border bg-card p-5">
          <div className="h-32 rounded-xl bg-secondary" />
          <div className="mt-4 h-4 w-2/3 rounded bg-secondary" />
          <div className="mt-2 h-4 w-1/2 rounded bg-secondary" />
        </div>
      ))}
    </div>
  );
}

function SectionEmpty({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-border bg-card/60 px-5 py-8 text-center text-muted-foreground">
      {text}
    </p>
  );
}

function SectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="mx-auto mt-12 max-w-2xl rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
      <h2 className="font-display text-2xl font-bold">No se han podido cargar los datos</h2>
      <p className="mt-2 text-muted-foreground">
        La portada sigue aquí; inténtalo de nuevo en unos segundos.
      </p>
      <Button type="button" className="mt-5" onClick={onRetry}>
        Reintentar
      </Button>
    </section>
  );
}

function CardImage({ row, alt, className }: { row: any; alt: string; className: string }) {
  if (row?.imagePath)
    return <HeicImage storagePath={row.imagePath} alt={alt} className={className} />;
  if (row?.cover_url && /^https?:\/\//i.test(row.cover_url))
    return <img src={row.cover_url} alt={alt} className={className} loading="lazy" />;
  if (row?.cover_url)
    return <HeicImage storagePath={row.cover_url} alt={alt} className={className} />;
  return (
    <div className={`${className} flex items-center justify-center bg-gradient-to-br from-secondary to-accent/40`}>
      <Globe2 className="h-10 w-10 text-primary/60" />
    </div>
  );
}

function HomeCounters({ data, loading }: { data?: HomeData; loading: boolean }) {
  const counters = [
    { icon: Globe2, label: "Países", value: data?.counters.countries, to: "/explore/countries", search: { view: "map" }, bg: bgMap },
    { icon: Plane, label: "Viajes", value: data?.counters.trips, to: "/explore/trips", search: undefined, bg: bgTrips },
    { icon: MapPin, label: "Ciudades", value: data?.counters.cities, to: "/explore/cities", search: undefined, bg: bgCities },
    { icon: Landmark, label: "Lugares", value: data?.counters.places, to: "/explore/essential-places", search: undefined, bg: bgPlaces },
  ] as const;
  return (
    <section
      aria-label="Todo lo vivido en cifras"
      className="mx-auto mt-10 grid w-full max-w-4xl grid-cols-2 gap-3 md:grid-cols-4 lg:relative lg:left-1/2 lg:w-screen lg:max-w-none lg:-translate-x-1/2 lg:px-6"
    >
      {counters.map(({ icon: Icon, label, value, to, search, bg }) => (
        <Link
          key={label}
          to={to as never}
          search={search as never}
          className="group relative overflow-hidden rounded-2xl border border-border p-5 text-center text-cream shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
        >
          <img
            src={bg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
          />
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/45 to-ink/25" />
          <span className="relative z-10 block">
            <Icon className="mx-auto h-5 w-5 text-cream drop-shadow-md" />
            <span className="mt-2 block font-display text-3xl font-bold tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
              {loading || value == null ? "…" : value.toLocaleString("es-ES")}
            </span>
            <span className="mt-1 flex items-center justify-center gap-1 text-sm text-cream/90">
              {label}
              <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
            </span>
          </span>
        </Link>
      ))}
    </section>
  );
}

function HomeAdditionalSections() {
  const cards = [
    { icon: Satellite, label: "Vista satélite", to: "/world", search: undefined, bg: bgSatellite },
    {
      icon: BookOpen,
      label: "Pasaporte digital",
      to: "/explore/countries",
      search: { view: "passport" },
      bg: bgPassport,
    },
    { icon: Camera, label: "Galería", to: "/explore/gallery", search: undefined, bg: bgGallery },
    {
      icon: MessageCircle,
      label: "Tus comentarios",
      to: "/comments",
      search: undefined,
      bg: bgComments,
    },
  ] as const;
  return (
    <section className="mt-16" aria-label="Apartados adicionales">
      <SectionHeading eyebrow="Apartados adicionales" title="para cerrar nuestra web" />
      <div className="mx-auto grid w-full max-w-4xl grid-cols-2 gap-3 md:grid-cols-4 lg:relative lg:left-1/2 lg:w-screen lg:max-w-none lg:-translate-x-1/2 lg:px-6">
        {cards.map(({ icon: Icon, label, to, search, bg }) => (
          <Link
            key={label}
            to={to as never}
            search={search as never}
            className="group relative overflow-hidden rounded-2xl border border-border p-5 text-center text-cream shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
          >
            <img
              src={bg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
            />
            <span
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/45 to-ink/25"
            />
            <span className="relative z-10 flex min-h-24 flex-col items-center justify-center">
              <Icon className="h-6 w-6 text-cream drop-shadow-md" />
              <span className="mt-3 flex items-center justify-center gap-1 font-display text-lg font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                {label}
                <ArrowRight className="h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function featuredTarget(item: FeaturedItem) {
  switch (item.content_type) {
    case "city":
      return { to: "/explore/cities/$id", params: { id: item.content_id }, search: { placeId: undefined } };
    case "trip":
      return { to: "/explore/trip-overview/$id", params: { id: item.content_id }, search: undefined };
    case "place":
      return { to: "/explore/essential-places", params: undefined, search: { placeId: item.content_id } };
    case "passport":
      return { to: "/explore/countries", params: undefined, search: { view: "passport", profileId: item.content_id } };
    case "profile":
      return { to: "/explore/profile", params: undefined, search: { userId: item.content_id } };
    case "photo":
      return {
        to: "/explore/gallery",
        params: undefined,
        search: { q: item.gallerySearch ?? undefined, type: "photo" },
      };
    case "instagram":
      return {
        to: "/explore/gallery",
        params: undefined,
        search: { q: item.gallerySearch ?? undefined, type: "instagram" },
      };
    default:
      return null;
  }
}

function FeaturedMedia({ item, className }: { item: FeaturedItem; className: string }) {
  const embedUrl = item.isPost ? instagramEmbedUrl(item.url) : null;
  if (embedUrl)
    return (
      // El marco de Instagram trae su cabecera (unos 54 px) encima de la
      // foto. En una tarjeta baja eso es casi todo lo que se veía, así
      // que el marco se desplaza hacia arriba y la foto llena la tarjeta.
      <div className="absolute inset-0 overflow-hidden bg-white">
        <iframe
          src={embedUrl}
          title={item.name}
          loading="lazy"
          scrolling="no"
          className="pointer-events-none h-[calc(100%+54px)] w-full -translate-y-[54px] border-0 bg-white"
        />
      </div>
    );
  if (item.storagePath) return <HeicImage storagePath={item.storagePath} alt={item.name} className={className} />;
  if (item.image) return <img src={item.image} alt={item.name} className={className} loading="lazy" />;
  const Icon = FEATURED_ICONS[item.content_type] ?? Star;
  return (
    <div className={`${className} flex items-center justify-center bg-gradient-to-br from-secondary to-accent/40`}>
      <Icon className="h-10 w-10 text-primary/60" />
    </div>
  );
}

function HomeFeatured({
  items,
  loading,
  error,
  onRetry,
  fallbackTrip,
  dataLoading,
}: {
  items: FeaturedItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  fallbackTrip: any | null;
  dataLoading: boolean;
}) {
  const [viewerItem, setViewerItem] = useState<FeaturedItem | null>(null);
  return (
    <section className="mt-16" aria-label="Destacados">
      <SectionHeading eyebrow="Destacados" title="Lo destacado de la semana" />
      {loading || dataLoading ? (
        <SectionSkeleton label="Cargando destacados" />
      ) : error ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-muted-foreground">No se han podido cargar los destacados.</p>
          <Button type="button" variant="outline" className="mt-4" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      ) : items.length === 0 && !fallbackTrip ? (
        <SectionEmpty text="Todavía no hay contenidos destacados." />
      ) : items.length === 0 && fallbackTrip ? (
        <Link
          to="/explore/trip-overview/$id"
          params={{ id: fallbackTrip.id }}
          className="group relative block overflow-hidden rounded-3xl border border-border shadow-soft"
        >
          <CardImage row={fallbackTrip} alt={fallbackTrip.name} className="h-80 w-full object-cover transition group-hover:scale-[1.02] md:h-96" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 text-cream md:p-8">
            <h3 className="font-display text-3xl font-bold md:text-4xl">{fallbackTrip.name}</h3>
            {fallbackTrip.description && (
              <p className="mt-2 line-clamp-2 max-w-2xl text-cream/85">{fallbackTrip.description}</p>
            )}
            <span className="mt-3 inline-flex items-center gap-1 font-medium">
              Ver el viaje <ArrowRight className="h-4 w-4" />
            </span>
          </div>
        </Link>
      ) : (
        (() => {
          const featured = items.slice(0, 4);
          const [main, ...side] = featured;
          const renderCard = (item: FeaturedItem, big: boolean) => {
            const target = featuredTarget(item);
            const card = (
              <article
                className={`group relative h-full overflow-hidden rounded-3xl border border-border shadow-soft ${
                  big ? "min-h-80 lg:min-h-[32rem]" : "min-h-36 lg:min-h-0"
                }`}
              >
                <FeaturedMedia item={item} className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-[1.02]" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />
                <span className="absolute left-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-full bg-ink/55 px-2.5 py-1 text-xs font-medium text-cream backdrop-blur-sm">
                  {(() => {
                    const Icon = FEATURED_ICONS[item.content_type] ?? Star;
                    return <Icon className="h-3.5 w-3.5 shrink-0" />;
                  })()}
                  <span className="truncate">{FEATURED_LABELS[item.content_type]}</span>
                </span>
                <div className={`absolute inset-x-0 bottom-0 text-cream ${big ? "p-6" : "p-3 lg:p-4"}`}>
                  <h3
                    className={`font-display font-bold ${
                      big ? "text-3xl md:text-4xl" : "line-clamp-2 text-sm leading-snug lg:text-lg"
                    }`}
                  >
                    {item.name}
                  </h3>
                  {item.description && (
                    <p
                      className={
                        big
                          ? "mt-2 line-clamp-2 max-w-2xl text-cream/85"
                          : "mt-0.5 line-clamp-1 text-xs text-cream/85"
                      }
                    >
                      {item.description}
                    </p>
                  )}
                </div>
              </article>
            );
            // Instagram se abre en el visor, sin salir de la portada.
            if (item.content_type === "instagram" && item.url)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewerItem(item)}
                  aria-label={item.name ? `Ampliar publicación de Instagram: ${item.name}` : "Ampliar publicación de Instagram"}
                  className="block h-full w-full min-w-0 cursor-zoom-in rounded-3xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {card}
                </button>
              );
            return target ? (
              <Link
                key={item.id}
                to={target.to as never}
                params={target.params as never}
                search={target.search as never}
                className="block h-full min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-3xl"
              >
                {card}
              </Link>
            ) : (
              <div key={item.id} className="h-full min-w-0">
                {card}
              </div>
            );
          };
          if (!main) return null;
          if (side.length === 0) return <div>{renderCard(main, true)}</div>;
          return (
            <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
              <div className="lg:col-span-2">{renderCard(main, true)}</div>
              <div
                className={`grid gap-4 lg:flex lg:flex-col lg:gap-5 ${
                  side.length === 1 ? "grid-cols-1" : side.length === 2 ? "grid-cols-2" : "grid-cols-3"
                }`}
              >
                {side.map((item) => (
                  <div key={item.id} className="min-w-0 lg:min-h-0 lg:flex-1">
                    {renderCard(item, false)}
                  </div>
                ))}
              </div>
            </div>
          );
        })()
      )}
      <MediaViewerDialog
        items={
          viewerItem
            ? [
                {
                  id: viewerItem.content_id,
                  kind: "instagram" as const,
                  url: viewerItem.url,
                  caption: viewerItem.name,
                },
              ]
            : []
        }
        selectedId={viewerItem?.content_id ?? null}
        open={Boolean(viewerItem)}
        onOpenChange={(open) => {
          if (!open) setViewerItem(null);
        }}
      />
    </section>
  );
}

function HomeFeaturedCities({ data, loading }: { data?: HomeData; loading: boolean }) {
  return (
    <section className="mt-16" aria-label="Ciudades destacadas">
      <SectionHeading eyebrow="Para empezar a explorar" title="Ciudades destacadas" />
      {loading ? (
        <SectionSkeleton label="Cargando ciudades" />
      ) : !data || data.featuredCities.length === 0 ? (
        <SectionEmpty text="Todavía no hay ciudades favoritas públicas que mostrar." />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {data.featuredCities.map((city: any) => (
            <Link
              key={city.id}
              to="/explore/cities/$id"
              params={{ id: city.id }}
              search={{ placeId: undefined }}
              className="group overflow-hidden rounded-3xl border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
            >
              <CardImage row={city} alt={city.name} className="h-44 w-full object-cover transition group-hover:scale-[1.03]" />
              <div className="p-5">
                <h3 className="font-display text-xl font-bold">{city.name}</h3>
                {city.country && <p className="text-sm text-muted-foreground">{city.country}</p>}
                {city.description && (
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{city.description}</p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function HomeWorld({ data, loading }: { data?: HomeData; loading: boolean }) {
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);
  const selectedRow = data?.countries.find((row) => row.country === selectedCountry) ?? null;
  const selectedFlag = selectedRow ? countryFlagUrl(selectedRow.country) : null;
  const stats = data
    ? [
        {
          icon: Globe2,
          label: "vueltas al mundo",
          value: data.profileStats.worldRounds.toLocaleString("es-ES", {
            maximumFractionDigits: 2,
          }),
          detail: `${Math.round(data.profileStats.totalKm).toLocaleString("es-ES")} km recorridos`,
        },
        {
          icon: Footprints,
          label: "vueltas al mundo andando",
          value: data.profileStats.walkingWorldRounds.toLocaleString("es-ES", {
            maximumFractionDigits: 2,
          }),
          detail: `${Math.round(data.profileStats.walkingKm).toLocaleString("es-ES")} km andando`,
        },
        {
          icon: Landmark,
          label: "días visitando",
          value: Math.round(data.profileStats.visitingDays).toLocaleString("es-ES"),
          detail: `(${(data.profileStats.visitingDays / 365.25).toLocaleString("es-ES", { maximumFractionDigits: 2 })} años)`,
        },
        {
          icon: Bus,
          label: "días a bordo",
          value: data.profileStats.travellingDays.toLocaleString("es-ES", {
            maximumFractionDigits: 1,
          }),
          detail: `${Math.round(data.profileStats.travellingKm).toLocaleString("es-ES")} km`,
        },
      ]
    : [];
  return (
    <section id="mapamundi" className="mt-16 scroll-mt-24" aria-label="Mi mundo en cifras">
      <SectionHeading
        eyebrow="Mapamundi"
        title="Mi mundo en cifras"
        text="Los países visitados, coloreados en el mapa con sus banderas y datos. Pincha un país en los filtros para centrarlo."
      />
      {loading ? (
        <SectionSkeleton label="Cargando países" />
      ) : !data ? (
        <SectionEmpty text="Sin datos de países por ahora." />
      ) : (
        <>
          {/* Cabecera de la sección: las cuatro estadísticas de Profile. */}
          <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-secondary via-card to-accent/30 p-4 shadow-soft sm:p-6">
            <Globe2
              className="absolute -right-8 -top-8 h-48 w-48 text-primary/10"
              aria-hidden="true"
            />
            <div className="relative grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              {stats.map(({ icon: Icon, label, value, detail }) => (
                <div
                  key={label}
                  className="flex w-full min-w-0 items-center gap-3 rounded-2xl bg-card/80 p-3 backdrop-blur sm:p-4"
                >
                  <Icon
                    className="h-8 w-8 shrink-0 text-primary sm:h-9 sm:w-9"
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block font-display text-xl font-bold tabular-nums sm:text-2xl">
                      {value}
                    </span>
                    <span className="block text-xs text-muted-foreground sm:text-sm">{label}</span>
                    <span className="block text-xs text-muted-foreground">{detail}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Mapamundi incrustado a la izquierda y filtros de país a la derecha. */}
          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              {/* En móvil, la tarjeta del país va encima del mapa y fuera de él,
                  para que no se superponga al país; en web sigue sobre el mapa. */}
              {selectedRow && (
                <div className="mb-4 w-full min-w-0 rounded-3xl border border-border bg-card p-4 shadow-soft lg:hidden">
                  <p className="flex min-w-0 items-center gap-2 font-display text-lg font-bold">
                    {selectedFlag && (
                      <img
                        src={selectedFlag}
                        alt={`Bandera de ${selectedRow.country}`}
                        className="h-4 w-6 shrink-0 rounded-sm object-cover shadow-sm"
                      />
                    )}
                    <span className="min-w-0 truncate">{selectedRow.country}</span>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedRow.cities} {selectedRow.cities === 1 ? "ciudad" : "ciudades"} ·{" "}
                    {selectedRow.trips} {selectedRow.trips === 1 ? "viaje" : "viajes"} ·{" "}
                    {Math.round(selectedRow.visits)}{" "}
                    {Math.round(selectedRow.visits) === 1 ? "vez" : "veces"}
                    {selectedRow.days > 0
                      ? ` · ${Math.round(selectedRow.days).toLocaleString("es-ES")} días`
                      : ""}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      to="/explore/countries/$country"
                      params={{ country: selectedRow.country }}
                      search={{ view: "table", countryTab: "cities" }}
                      className="rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground transition hover:brightness-110"
                    >
                      Ver {selectedRow.country}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSelectedCountry(null)}
                      className="rounded-full border border-border bg-secondary/60 px-3.5 py-1.5 text-sm font-medium transition hover:bg-secondary"
                    >
                      Vista general
                    </button>
                  </div>
                </div>
              )}
              {data.countries.length === 0 ? (
                <SectionEmpty text="Todavía no hay países públicos que mostrar en el mapa." />
              ) : (
                <Suspense
                  fallback={
                    <div
                      className="grid h-[380px] w-full place-items-center rounded-3xl border border-border bg-secondary text-sm text-muted-foreground lg:h-[520px]"
                      aria-busy="true"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Globe2 className="h-5 w-5 animate-pulse text-primary" aria-hidden="true" />
                        Cargando el mapamundi…
                      </span>
                    </div>
                  }
                >
                  <HomeWorldMap
                    rows={data.countries}
                    selectedCountry={selectedCountry}
                    onSelectCountry={setSelectedCountry}
                  />
                </Suspense>
              )}
              <p className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span>
                  <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
                  Visitados
                </span>
                <span>
                  <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-blue-600" />
                  Planificados
                </span>
                <span>
                  <i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-green-600" />
                  En curso
                </span>
                {selectedCountry && (
                  <button
                    type="button"
                    onClick={() => setSelectedCountry(null)}
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Volver a la vista general
                  </button>
                )}
              </p>
            </div>
            <div className="min-w-0 rounded-3xl border border-border bg-card p-5 shadow-soft sm:p-6">
              <h3 className="font-display text-xl font-bold">Países</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Pincha un país y el mapamundi se centra en él.
              </p>
              {data.countries.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Todavía no hay países públicos.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedCountry(null)}
                    aria-pressed={selectedCountry === null}
                    className={`mt-4 flex w-full items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                      selectedCountry === null
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/60 hover:bg-secondary"
                    }`}
                  >
                    <Globe2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Vista general
                    <span
                      className={`ml-auto tabular-nums ${
                        selectedCountry === null
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      }`}
                    >
                      {data.countries.length}
                    </span>
                  </button>
                  <ul className="mt-2 flex max-h-80 flex-col gap-1 overflow-y-auto pr-1 lg:max-h-[400px]">
                    {data.countries.map((row) => {
                      const flag = countryFlagUrl(row.country);
                      const active = row.country === selectedCountry;
                      return (
                        <li key={row.country}>
                          <button
                            type="button"
                            onClick={() => setSelectedCountry(active ? null : row.country)}
                            aria-pressed={active}
                            className={`flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-sm transition ${
                              active
                                ? "bg-primary font-medium text-primary-foreground"
                                : "bg-secondary/40 hover:bg-secondary"
                            }`}
                          >
                            {flag ? (
                              <img
                                src={flag}
                                alt=""
                                className="h-4 w-6 shrink-0 rounded-sm object-cover shadow-sm"
                                loading="lazy"
                              />
                            ) : (
                              <span
                                className="h-4 w-6 shrink-0 rounded-sm bg-secondary"
                                aria-hidden="true"
                              />
                            )}
                            <span className="min-w-0 truncate">{row.country}</span>
                            <span
                              className={`ml-auto shrink-0 tabular-nums ${
                                active ? "text-primary-foreground/80" : "text-muted-foreground"
                              }`}
                            >
                              {row.cities} {row.cities === 1 ? "ciudad" : "ciudades"}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function HomeOneDay({ data, loading }: { data?: HomeData; loading: boolean }) {
  const options = data?.oneDayOptions ?? [];
  const allOptions = data?.oneDayAll ?? options;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cityQuery, setCityQuery] = useState("");
  // Modo de la ruta: monumento (lugares imprescindibles, por defecto),
  // restaurantes (con categoría) u hoteles.
  const [mode, setMode] = useState<"places" | "restaurants" | "hotels">("places");
  // Sin literal junto al icono hasta que José selecciona una categoría
  // en la ventana emergente («Todas» incluida); null = aún sin seleccionar.
  const [restaurantCategory, setRestaurantCategory] = useState<string | null>(null);
  const [categoryPopupOpen, setCategoryPopupOpen] = useState(false);
  const selected =
    allOptions.find((o) => o.city.id === selectedId) ?? options[0] ?? allOptions[0];
  const cityMatches = useMemo(() => {
    const q = cityQuery.trim().toLocaleLowerCase("es");
    if (q.length < 2) return [];
    return allOptions
      .filter(
        (o) =>
          String(o.city.name ?? "").toLocaleLowerCase("es").includes(q) ||
          String(o.city.country ?? "").toLocaleLowerCase("es").includes(q),
      )
      .slice(0, 8);
  }, [allOptions, cityQuery]);
  const cityRestaurants = (selected?.restaurants ?? []).filter(
    (r: any) =>
      !restaurantCategory ||
      restaurantCategory === "Todas" ||
      normalizeRestaurantCategory(r.cuisine) === restaurantCategory,
  );
  const results: any[] =
    mode === "restaurants"
      ? cityRestaurants.slice(0, 8)
      : mode === "hotels"
        ? (selected?.hotels ?? [])
        : (selected?.places ?? []);
  const modeText =
    mode === "restaurants"
      ? !restaurantCategory || restaurantCategory === "Todas"
        ? "Los restaurantes de la ciudad, para comer en una jornada."
        : `Los restaurantes de ${restaurantCategory} de la ciudad, para comer en una jornada.`
      : mode === "hotels"
        ? "Los hoteles de la ciudad, para dormir esa noche."
        : "Los lugares imprescindibles de la ciudad, en orden para recorrerlos en una jornada.";
  const emptyText =
    mode === "restaurants"
      ? !restaurantCategory || restaurantCategory === "Todas"
        ? `Todavía no hay restaurantes públicos en ${selected?.city.name}.`
        : `Todavía no hay restaurantes de ${restaurantCategory} en ${selected?.city.name}.`
      : mode === "hotels"
        ? `Todavía no hay hoteles públicos en ${selected?.city.name}.`
        : `Todavía no hay lugares imprescindibles en ${selected?.city.name}.`;
  const modeButtonClass = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
      active
        ? "bg-primary text-primary-foreground"
        : "bg-secondary text-foreground hover:bg-secondary/70"
    }`;
  return (
    <section className="mt-16" aria-label="Si solo tienes un día">
      <SectionHeading
        eyebrow="Ruta exprés"
        title={selected ? `Si solo tienes un día en ${selected.city.name}` : "Si solo tienes un día…"}
        text={modeText}
      />
      {loading ? (
        <SectionSkeleton label="Cargando ruta de un día" />
      ) : !selected ? (
        <SectionEmpty text="Todavía no hay ciudades con lugares imprescindibles para montar la ruta." />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
          <div className="border-b border-border p-4">
            <label className="sr-only" htmlFor="one-day-city-search">
              Buscar otra ciudad
            </label>
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="one-day-city-search"
                value={cityQuery}
                onChange={(event) => setCityQuery(event.target.value)}
                placeholder="Busca cualquier otra ciudad…"
                className="w-full rounded-full border border-input bg-background py-2 pl-9 pr-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              />
            </div>
            {cityQuery.trim().length >= 2 && (
              <ul className="mt-2 max-w-md overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-soft">
                {cityMatches.length === 0 ? (
                  <li className="px-4 py-3 text-sm text-muted-foreground">
                    Sin ciudades para esa búsqueda.
                  </li>
                ) : (
                  cityMatches.map((option) => (
                    <li key={option.city.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(option.city.id);
                          setCityQuery("");
                        }}
                        className="flex w-full items-baseline gap-2 px-4 py-2.5 text-left text-sm transition hover:bg-secondary"
                      >
                        <span className="font-medium">{option.city.name}</span>
                        {option.city.country && (
                          <span className="text-muted-foreground">{option.city.country}</span>
                        )}
                        <span className="ml-auto text-xs text-muted-foreground">
                          {mode === "restaurants"
                            ? `${option.restaurants.length} restaurantes`
                            : mode === "hotels"
                              ? `${option.hotels.length} hoteles`
                              : `${option.places.length} lugares`}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={mode === "places"}
                aria-label="Lugares imprescindibles"
                title="Lugares imprescindibles"
                onClick={() => {
                  setMode("places");
                  setRestaurantCategory(null);
                  setCategoryPopupOpen(false);
                }}
                className={modeButtonClass(mode === "places")}
              >
                <Landmark className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="relative">
                <button
                  type="button"
                  aria-pressed={mode === "restaurants"}
                  aria-haspopup="listbox"
                  aria-expanded={categoryPopupOpen}
                  aria-label={restaurantCategory ? `Restaurantes, categoría ${restaurantCategory}` : "Restaurantes"}
                  title="Restaurantes"
                  onClick={() => {
                    setMode("restaurants");
                    setCategoryPopupOpen((open) => !open);
                  }}
                  className={modeButtonClass(mode === "restaurants")}
                >
                  <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
                  {mode === "restaurants" && restaurantCategory && <span>{restaurantCategory}</span>}
                </button>
                {categoryPopupOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Cerrar categorías de restaurantes"
                      onClick={() => setCategoryPopupOpen(false)}
                      className="fixed inset-0 z-10 cursor-default"
                    />
                    <ul
                      role="listbox"
                      aria-label="Categorías de restaurantes"
                      className="absolute left-0 top-full z-20 mt-2 max-h-72 w-64 overflow-y-auto rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-soft"
                    >
                      {["Todas", ...RESTAURANT_CATEGORIES].map((category) => (
                        <li key={category} role="option" aria-selected={category === restaurantCategory}>
                          <button
                            type="button"
                            onClick={() => {
                              setRestaurantCategory(category);
                              setMode("restaurants");
                              setCategoryPopupOpen(false);
                            }}
                            className={`flex w-full items-center rounded-xl px-3.5 py-2 text-left text-sm transition hover:bg-secondary ${
                              category === restaurantCategory
                                ? "bg-secondary font-medium"
                                : ""
                            }`}
                          >
                            {category}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <button
                type="button"
                aria-pressed={mode === "hotels"}
                aria-label="Hoteles"
                title="Hoteles"
                onClick={() => {
                  setMode("hotels");
                  setRestaurantCategory(null);
                  setCategoryPopupOpen(false);
                }}
                className={modeButtonClass(mode === "hotels")}
              >
                <BedDouble className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
            {options.map((option) => (
              <button
                key={option.city.id}
                type="button"
                onClick={() => setSelectedId(option.city.id)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  option.city.id === selected.city.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-foreground hover:bg-secondary/70"
                }`}
              >
                {option.city.name}
              </button>
            ))}
            </div>
          </div>
          <div className="grid md:grid-cols-5">
            <CardImage row={selected.city} alt={selected.city.name} className="h-56 w-full object-cover md:col-span-2 md:h-full" />
            <div className="p-6 md:col-span-3">
              {results.length === 0 ? (
                <p className="text-sm text-muted-foreground">{emptyText}</p>
              ) : (
                <ol className="space-y-3">
                  {results.map((row: any, index: number) => {
                    const detail =
                      mode === "restaurants"
                        ? [normalizeRestaurantCategory(row.cuisine), row.description]
                            .filter(Boolean)
                            .join(" · ")
                        : mode === "hotels"
                          ? row.zona_recomendada
                          : row.description;
                    return (
                      <li key={row.id} className="flex items-baseline gap-3">
                        <span className="flex h-6 w-6 shrink-0 translate-y-1 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                          {index + 1}
                        </span>
                        <span>
                          <Link
                            to="/explore/essential-places"
                            search={{
                              placeId: row.id,
                              cityId: row.city_id ?? selected.city.id,
                              siteType:
                                mode === "restaurants"
                                  ? "restaurant"
                                  : mode === "hotels"
                                    ? "hotel"
                                    : "place",
                            }}
                            className="font-medium hover:text-primary"
                          >
                            {row.name}
                          </Link>
                          {detail && (
                            <span className="block text-sm text-muted-foreground line-clamp-1">
                              {detail}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              <Link
                to="/explore/cities/$id"
                params={{ id: selected.city.id }}
                search={{ placeId: undefined }}
                className="mt-5 inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Ver {selected.city.name} completo <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Bandera del país del elemento, fija a la derecha sin encoger. */
function CountryFlag({ country }: { country?: string | null }) {
  const flag = country ? countryFlagUrl(country) : null;
  if (!flag) return null;
  return (
    <img
      src={flag}
      alt={`Bandera de ${country}`}
      title={country ?? undefined}
      className="h-4 w-6 shrink-0 self-center rounded-sm object-cover shadow-sm"
      loading="lazy"
    />
  );
}

function FavoriteCard({
  title,
  icon: Icon,
  rows,
  render,
  countryOf,
  emptyText = "Sin favoritos públicos todavía.",
}: {
  title: string;
  icon: typeof Star;
  rows: any[];
  render: (row: any) => React.ReactNode;
  countryOf?: (row: any) => string | null | undefined;
  emptyText?: string;
}) {
  return (
    <section className="w-full min-w-0 rounded-3xl border border-border bg-card p-5 shadow-soft">
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
        <Icon className="h-5 w-5 text-primary" /> {title}
      </h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ol className="mt-3 space-y-1.5 text-sm">
          {rows.map((row, index) => (
            <li key={row.id} className="flex w-full min-w-0 items-baseline gap-2">
              <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">
                {index + 1}.
              </span>
              {render(row)}
              <CountryFlag country={countryOf?.(row)} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function HomeFavorites({ data, loading }: { data?: HomeData; loading: boolean }) {
  const fav = data?.favorites;
  const cityName = (row: any) => data?.searchIndex.cityNameById.get(row.city_id);
  const cityCountry = (row: any) => data?.searchIndex.cityCountryById.get(row.city_id);
  const siteLink = (row: any, kind: "place" | "restaurant" | "hotel") =>
    kind === "place" ? (
      <Link
        to="/explore/essential-places"
        search={{ placeId: row.id, cityId: row.city_id }}
        className="min-w-0 flex-1 truncate hover:text-primary"
      >
        {row.name}
        {cityName(row) && <span className="text-muted-foreground"> · {cityName(row)}</span>}
      </Link>
    ) : row.city_id ? (
      <Link
        to="/explore/cities/$id"
        params={{ id: row.city_id }}
        search={{ placeId: undefined }}
        className="min-w-0 flex-1 truncate hover:text-primary"
      >
        {row.name}
        {cityName(row) && <span className="text-muted-foreground"> · {cityName(row)}</span>}
      </Link>
    ) : (
      <span className="min-w-0 flex-1 truncate">{row.name}</span>
    );
  return (
    <section className="mt-16" aria-label="Favoritos">
      <SectionHeading
        eyebrow="En esta web"
        title="Favoritos"
        text="Los primeros de cada lista de favoritos."
      />
      {loading ? (
        <SectionSkeleton label="Cargando favoritos" />
      ) : (
        <div className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          <FavoriteCard
            title="Viajes favoritos"
            icon={Plane}
            rows={fav?.trips ?? []}
            countryOf={(t) => t.countries?.[0]}
            render={(t) => (
              <Link to="/explore/trip-overview/$id" params={{ id: t.id }} className="min-w-0 flex-1 truncate hover:text-primary">
                {t.name}
                {t.countries?.[0] && <span className="text-muted-foreground"> · {t.countries[0]}</span>}
              </Link>
            )}
          />
          <FavoriteCard
            title="Ciudades favoritas"
            icon={MapPin}
            rows={fav?.cities ?? []}
            countryOf={(c) => c.country}
            render={(c) => (
              <Link
                to="/explore/cities/$id"
                params={{ id: c.id }}
                search={{ placeId: undefined }}
                className="min-w-0 flex-1 truncate hover:text-primary"
              >
                {c.name}
                {c.country && <span className="text-muted-foreground"> · {c.country}</span>}
              </Link>
            )}
          />
          <FavoriteCard title="Lugares favoritos" icon={Landmark} rows={fav?.places ?? []} countryOf={cityCountry} render={(r) => siteLink(r, "place")} />
          <FavoriteCard title="Restaurantes favoritos" icon={UtensilsCrossed} rows={fav?.restaurants ?? []} countryOf={cityCountry} render={(r) => siteLink(r, "restaurant")} />
          <FavoriteCard title="Hoteles favoritos" icon={BedDouble} rows={fav?.hotels ?? []} countryOf={cityCountry} render={(r) => siteLink(r, "hotel")} />
          <FavoriteCard
            title="Países favoritos"
            icon={Plane}
            rows={(data?.mostVisitedCountries ?? []).map((c) => ({ id: c.country, ...c }))}
            countryOf={(c) => c.country}
            emptyText="Sin países visitados todavía."
            render={(c) => (
              <Link
                to="/explore/countries/$country"
                params={{ country: c.country }}
                search={{ view: "table", countryTab: "cities" }}
                className="min-w-0 flex-1 truncate hover:text-primary"
              >
                {c.country}
                <span className="text-muted-foreground"> · {c.times} {c.times === 1 ? "visita" : "visitas"}</span>
              </Link>
            )}
          />
        </div>
      )}
    </section>
  );
}

function HomeRankings({ data, loading }: { data?: HomeData; loading: boolean }) {
  return (
    <section className="mt-16" aria-label="Rankings y colecciones">
      <SectionHeading eyebrow="El diario en listas" title="Rankings personales y colecciones" />
      {loading ? (
        <SectionSkeleton label="Cargando rankings" />
      ) : !data || (data.rankings.length === 0 && data.collections.length === 0) ? (
        <SectionEmpty text="Todavía no hay datos suficientes para rankings ni colecciones." />
      ) : (
        <>
          {data.rankings.length > 0 && (
            <div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.rankings.map((ranking) => (
                <section key={ranking.title} className="w-full min-w-0 rounded-3xl border border-border bg-card p-5 shadow-soft">
                  <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
                    <Trophy className="h-5 w-5 text-primary" /> {ranking.title}
                  </h3>
                  <ol className="mt-3 space-y-1 text-sm">
                    {ranking.items.map((item, index) => (
                      <li key={`${item.label}-${index}`}>
                        <Link
                          to={item.target.to as never}
                          params={item.target.params as never}
                          search={item.target.search as never}
                          className="group -mx-2 flex w-full min-w-0 items-baseline gap-2 rounded-xl px-2 py-0.5 transition hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                        >
                          <span className="w-5 shrink-0 text-right font-display font-bold text-primary">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-medium group-hover:text-primary group-hover:underline">
                              {item.label}
                            </span>{" "}
                            <span className="font-normal text-muted-foreground">· {item.detail}</span>
                          </span>
                          <CountryFlag country={item.country} />
                        </Link>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
          {data.collections.length > 0 && (
            <div className="mt-5 grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {data.collections.map((collection) => {
                const bg = COLLECTION_BACKGROUNDS[collection.name];
                return (
                  <section
                    key={collection.name}
                    className={`group relative w-full min-w-0 overflow-hidden rounded-3xl border border-border p-5 shadow-soft transition hover:-translate-y-0.5 ${
                      bg ? "text-cream" : "bg-secondary/50"
                    }`}
                  >
                    {/* La tarjeta entera navega a lugares filtrados por esta
                        categoría; el conteo es de todos los lugares, así que
                        llega con «Solo imprescindibles» desmarcado. */}
                    <Link
                      to="/explore/essential-places"
                      search={{ category: collection.name, essential: false }}
                      aria-label={`Ver todos los lugares de ${collection.name}`}
                      className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                    />
                    {bg && (
                      <>
                        <img
                          src={bg}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/45 to-ink/25"
                        />
                      </>
                    )}
                    <div className="pointer-events-none relative z-20">
                      <h3 className="flex items-center gap-2 font-display text-lg font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                        <Layers className={`h-5 w-5 ${bg ? "text-cream" : "text-primary"}`} />{" "}
                        {collection.name}
                      </h3>
                      <p className={`mt-1 text-sm ${bg ? "text-cream/90" : "text-muted-foreground"}`}>
                        {collection.count} {collection.count === 1 ? "lugar" : "lugares"}
                      </p>
                      {collection.samples.length > 0 && (
                        <p
                          className={`mt-2 flex flex-wrap items-baseline gap-x-1.5 text-sm ${
                            bg ? "text-cream/90" : "text-muted-foreground"
                          }`}
                        >
                          {collection.samples.map((sample, index) => (
                            <span key={sample.id} className="inline-flex items-baseline gap-x-1.5">
                              {index > 0 && <span aria-hidden="true">·</span>}
                              <Link
                                to="/explore/essential-places"
                                search={{ placeId: sample.id, cityId: sample.cityId ?? undefined }}
                                className={`pointer-events-auto relative z-30 cursor-pointer underline-offset-2 transition hover:underline focus-visible:outline-none focus-visible:ring-2 ${
                                  bg
                                    ? "hover:text-cream focus-visible:ring-cream/70"
                                    : "hover:text-primary focus-visible:ring-primary/60"
                                }`}
                              >
                                {sample.name}
                              </Link>
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HomeOnThisDay({ data, loading }: { data?: HomeData; loading: boolean }) {
  const trips = data?.onThisDay ?? [];
  const nearest = data?.nearestTrip ?? null;
  const formatDate = (value: string) =>
    new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  return (
    <section className="mt-16" aria-label="Tal día como hoy">
      <SectionHeading eyebrow="Memoria viajera" title="Tal día como hoy" />
      {loading ? (
        <SectionSkeleton label="Cargando tal día como hoy" />
      ) : trips.length > 0 ? (
        <div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((trip: any) => (
            <Link
              key={trip.id}
              to="/explore/trip-overview/$id"
              params={{ id: trip.id }}
              className="group overflow-hidden rounded-3xl border border-border bg-card shadow-soft transition hover:-translate-y-0.5"
            >
              <CardImage row={trip} alt={trip.name} className="h-40 w-full object-cover" />
              <div className="p-5">
                <h3 className="font-display text-xl font-bold">{trip.name}</h3>
                <p className="text-sm text-muted-foreground">Empezó el {formatDate(trip.start_date)}</p>
              </div>
            </Link>
          ))}
        </div>
      ) : nearest ? (
        <div className="grid w-full overflow-hidden rounded-3xl border border-border bg-card shadow-soft md:grid-cols-5">
          <CardImage row={nearest} alt={nearest.name} className="h-52 w-full object-cover md:col-span-2 md:h-full" />
          <div className="p-6 md:col-span-3">
            <p className="text-muted-foreground">
              Hoy no empezó ningún viaje; el más cercano en el calendario es este:
            </p>
            <h3 className="mt-2 font-display text-2xl font-bold">{nearest.name}</h3>
            <p className="text-sm text-muted-foreground">Empezó el {formatDate(nearest.start_date)}</p>
            <Link
              to="/explore/trip-overview/$id"
              params={{ id: nearest.id }}
              className="mt-4 inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Recordar el viaje <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : (
        <SectionEmpty text="Todavía no hay viajes con fecha para recordar tal día como hoy." />
      )}
    </section>
  );
}

function HomeSearch({ data }: { data?: HomeData }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | "place" | "restaurant" | "hotel">("all");
  const [essentialOnly, setEssentialOnly] = useState(false);

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    if (!data || q.length < 2) return [];
    const idx = data.searchIndex;
    const matches = (row: any) =>
      [row.name, row.country, idx.cityNameById.get(row.city_id), ...(row.countries ?? [])]
        .filter(Boolean)
        .some((value: string) => value.toLocaleLowerCase("es").includes(q));
    const essential = (row: any) =>
      !essentialOnly ||
      (row.relevance === "imprescindible" && (row.rating == null || Number(row.rating) === 5));
    const site = (kind: string, label: string, rows: any[]) =>
      rows
        .filter((r) => matches(r) && essential(r))
        .map((r) => ({
          key: `${kind}:${r.id}`,
          label,
          name: r.name,
          detail: idx.cityNameById.get(r.city_id) ?? "",
          to:
            kind === "place"
              ? "/explore/essential-places"
              : r.city_id
                ? "/explore/cities/$id"
                : "/explore/cities",
          params: kind !== "place" && r.city_id ? { id: r.city_id } : undefined,
          search: kind === "place" ? { placeId: r.id, cityId: r.city_id } : { placeId: undefined },
        }));

    const out: any[] = [];
    if (type === "all") {
      out.push(...tripsResults(idx.trips), ...cityResults(idx.cities));
    }
    if (type === "all" || type === "place") out.push(...site("place", "Lugar", idx.places));
    if (type === "all" || type === "restaurant")
      out.push(...site("restaurant", "Restaurante", idx.restaurants));
    if (type === "all" || type === "hotel") out.push(...site("hotel", "Hotel", idx.hotels));
    return out.slice(0, 8);

    function tripsResults(rows: any[]) {
      return rows
        .filter((r) => matches(r) && essential(r))
        .map((r) => ({
          key: `trip:${r.id}`,
          label: "Viaje",
          name: r.name,
          detail: (r.countries ?? []).join(", "),
          to: "/explore/trip-overview/$id",
          params: { id: r.id },
          search: undefined,
        }));
    }
    function cityResults(rows: any[]) {
      return rows
        .filter((r) => matches(r) && essential(r))
        .map((r) => ({
          key: `city:${r.id}`,
          label: "Ciudad",
          name: r.name,
          detail: r.country ?? "",
          to: "/explore/cities/$id",
          params: { id: r.id },
          search: { placeId: undefined },
        }));
    }
  }, [data, query, type, essentialOnly]);

  const inputClass =
    "rounded-full border border-cream/40 bg-ink/35 px-4 py-2 text-sm text-cream placeholder:text-cream/60 backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream/70";
  return (
    <div className="mt-8 max-w-2xl">
      <label className="sr-only" htmlFor="home-search">
        Buscar en Travesías
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-cream/70" />
        <input
          id="home-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Busca una ciudad, un lugar, un restaurante…"
          className={`${inputClass} w-full py-3 pl-12 pr-4 text-base`}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="home-search-type">
          Tipo
        </label>
        <select
          id="home-search-type"
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
          className={inputClass}
        >
          <option value="all">Todo</option>
          <option value="place">Lugares</option>
          <option value="restaurant">Restaurantes</option>
          <option value="hotel">Hoteles</option>
        </select>
        <label className={`${inputClass} inline-flex cursor-pointer items-center gap-2`}>
          <input
            type="checkbox"
            checked={essentialOnly}
            onChange={(e) => setEssentialOnly(e.target.checked)}
          />
          Imprescindibles
        </label>
      </div>
      {query.trim().length >= 2 && (
        <ul className="mt-3 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-warm">
          {results.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted-foreground">
              {data ? "Sin resultados públicos para esa búsqueda." : "Cargando datos públicos…"}
            </li>
          ) : (
            results.map((result: any) => (
              <li key={result.key}>
                <Link
                  to={result.to as never}
                  params={result.params as never}
                  search={result.search as never}
                  className="flex items-baseline gap-3 px-4 py-3 text-sm transition hover:bg-secondary"
                >
                  <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-primary">
                    {result.label}
                  </span>
                  <span className="min-w-0 truncate font-medium">{result.name}</span>
                  {result.detail && (
                    <span className="truncate text-muted-foreground">{result.detail}</span>
                  )}
                </Link>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

