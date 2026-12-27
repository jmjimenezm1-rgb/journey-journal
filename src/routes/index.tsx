import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  Globe2,
  Plane,
  Landmark,
  Maximize2,
  Minimize2,
  X,
  FileText,
  Search,
  Star,
  UtensilsCrossed,
  BedDouble,
  ArrowRight,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import heroImg from "@/assets/hero-travel.jpg";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { OriginalHomePage } from "@/components/home/OriginalHomePage";
import { HeicImage } from "@/components/HeicImage";
import { getPhotoUrl } from "@/lib/photo-url";
import { resolveCopiedIds } from "@/lib/copied-media";
import {
  DEFAULT_HOME_SETTINGS,
  fetchHomePageData,
  fetchHomePageSettings,
  resolveHomeTravelerId,
} from "@/lib/home-page";

type WelcomeContentType =
  | "home_media"
  | "trip"
  | "city"
  | "place"
  | "photo"
  | "instagram"
  | "route";

type WelcomeItem = {
  id: string;
  name?: string | null;
  description?: string | null;
  country?: string | null;
  city_id?: string | null;
  storage_path?: string | null;
  caption?: string | null;
  url?: string | null;
};

function isPublicWelcomeRoute(value: string, format: string | null | undefined) {
  const route = value.trim();
  if (format === "url") return /^https?:\/\//i.test(route);
  return /^\/(?!\/|admin(?:\/|$)|login(?:\/|$)|_authenticated(?:\/|$)|api(?:\/|$))/.test(route);
}

type FeaturedItem = {
  id: string;
  slot: number;
  content_type: "city" | "trip" | "place" | "photo" | "instagram" | "passport" | "profile";
  content_id: string;
  name: string;
  image?: string | null;
  url?: string | null;
  storagePath?: string | null;
  isPost?: boolean;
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
  const navigate = useNavigate();
  const [displayTarget, setDisplayTarget] = useState<"web" | "mobile">("web");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaMaximized, setMediaMaximized] = useState(false);
  const [mediaButtonRipple, setMediaButtonRipple] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const scrollToMapamundi = () => {
    document.getElementById("mapamundi")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const updateTarget = () => setDisplayTarget(mediaQuery.matches ? "mobile" : "web");
    updateTarget();
    mediaQuery.addEventListener("change", updateTarget);
    return () => mediaQuery.removeEventListener("change", updateTarget);
  }, []);
  const { data: homeMedia } = useQuery({
    queryKey: ["home-media-visible", displayTarget],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,display_target,created_at")
        .eq("show_on_home", true)
        .order("created_at", { ascending: false })
        .limit(2);
      if (error) throw error;
      const items = data ?? [];
      const matching = items.filter(
        (item) => item.display_target === displayTarget || item.display_target === "both",
      );
      return matching[0] ?? (items.length === 1 ? items[0] : null);
    },
  });
  const { data: homeMediaSettings } = useQuery({
    queryKey: ["home-media-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media_settings")
        .select(
          "button_pulse,icon_menu_pulse,welcome_button_label,welcome_content_type,welcome_content_id,welcome_route,welcome_route_format",
        )
        .eq("id", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  // Parámetros de portada configurados en Admin (privado). Si la BD no
  // responde se usan los valores por defecto: foto guardada, beis claro
  // y datos de todos los viajeros.
  const { data: homeSettings = DEFAULT_HOME_SETTINGS } = useQuery({
    queryKey: ["home-page-settings"],
    queryFn: fetchHomePageSettings,
  });
  const { data: homeTravelerId = null } = useQuery({
    queryKey: ["home-page-traveler", homeSettings.allTravelers, homeSettings.travelerUserId],
    queryFn: () => resolveHomeTravelerId(homeSettings),
  });
  const { data: homeData } = useQuery({
    queryKey: ["home-page-data", homeTravelerId],
    queryFn: () => fetchHomePageData(homeTravelerId),
  });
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
  // La foto guardada en el código es siempre el valor por defecto, también
  // si la foto de galería elegida ya no existe o la BD no responde.
  const heroSrc =
    homeSettings.heroSource === "gallery" && galleryHeroUrl ? galleryHeroUrl : heroImg;
  const darkHome = homeSettings.background === "dark-brown";
  const homeMediaUrl = homeMedia
    ? supabase.storage.from("home-media").getPublicUrl(homeMedia.storage_path).data.publicUrl
    : null;
  const welcomeType =
    (homeMediaSettings?.welcome_content_type as WelcomeContentType | undefined) ?? "home_media";
  const { data: selectedWelcomeItem } = useQuery<WelcomeItem | null>({
    queryKey: ["home-welcome-content", welcomeType, homeMediaSettings?.welcome_content_id],
    enabled: welcomeType !== "home_media" && Boolean(homeMediaSettings?.welcome_content_id),
    queryFn: async () => {
      const contentId = homeMediaSettings?.welcome_content_id;
      if (!contentId) return null;
      if (welcomeType === "trip")
        return (
          await supabase
            .from("trips")
            .select("id,name,description,countries")
            .eq("id", contentId)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      if (welcomeType === "city")
        return (
          await supabase
            .from("cities")
            .select("id,name,country,description")
            .eq("id", contentId)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      if (welcomeType === "place")
        return (
          await supabase
            .from("places")
            .select("id,name,description,city_id,google_maps_url")
            .eq("id", contentId)
            .eq("visibility", "public")
            .eq("relevance", "imprescindible")
            .eq("rating", 5)
            .maybeSingle()
        ).data;
      if (welcomeType === "photo")
        return (
          await supabase
            .from("photos")
            .select("id,storage_path,caption,city_name,site_name")
            .eq("id", contentId)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      if (welcomeType === "instagram")
        return (
          await supabase
            .from("instagram_embeds")
            .select("id,url,caption,city_name,site_name")
            .eq("id", contentId)
            .eq("visibility", "public")
            .maybeSingle()
        ).data;
      return null;
    },
  });
  const welcomeAvailable =
    welcomeType === "home_media"
      ? Boolean(homeMedia && homeMediaUrl)
      : welcomeType === "route"
        ? Boolean(
            homeMediaSettings?.welcome_route &&
            isPublicWelcomeRoute(
              homeMediaSettings.welcome_route,
              homeMediaSettings.welcome_route_format,
            ),
          )
        : Boolean(selectedWelcomeItem);
  const { data: guideMedia } = useQuery({
    queryKey: ["home-media-guide-public", displayTarget],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,display_target,created_at")
        .eq("show_in_guide", true)
        .order("created_at", { ascending: false })
        .limit(2);
      if (error) throw error;
      const items = data ?? [];
      return (
        items.filter(
          (item) => item.display_target === displayTarget || item.display_target === "both",
        )[0] ?? (items.length === 1 ? items[0] : null)
      );
    },
  });
  const guideMediaUrl = guideMedia
    ? supabase.storage.from("home-media").getPublicUrl(guideMedia.storage_path).data.publicUrl
    : null;
  const { data: featuredItems = [] } = useQuery<FeaturedItem[]>({
    queryKey: ["home-featured-content"],
    queryFn: async () => {
      const { data: selections, error } = await (supabase as any)
        .from("home_featured_content")
        .select("id,slot,content_type,content_id")
        .order("slot");
      if (error) throw error;
      const result = await Promise.all(
        (selections ?? []).map(async (selection: any) => {
          const type = selection.content_type;
          let item: any = null;
          if (type === "trip") {
            item = (
              await supabase
                .from("trips")
                .select("id,name,cover_url")
                .eq("id", selection.content_id)
                .eq("visibility", "public")
                .maybeSingle()
            ).data;
            if (item && !item.cover_url) {
              const { data: cover } = await supabase
                .from("photos")
                .select("storage_path")
                .eq("trip_id", selection.content_id)
                .eq("visibility", "public")
                .order("is_cover", { ascending: false })
                .order("is_favorite", { ascending: false })
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              if (cover?.storage_path) item = { ...item, storage_path: cover.storage_path };
            }
          }
          if (type === "city") {
            item = (
              await supabase
                .from("cities")
                .select("id,name,cover_url")
                .eq("id", selection.content_id)
                .eq("visibility", "public")
                .maybeSingle()
            ).data;
            if (item && !item.cover_url) {
              const { data: cover } = await supabase
                .from("photos")
                .select("storage_path")
                .eq("city_id", selection.content_id)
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
                .select("id,name,city_id,cover_url")
                .eq("id", selection.content_id)
                .eq("visibility", "public")
                .maybeSingle()
            ).data;
            if (item) {
              const placeIds = await resolveCopiedIds(
                "places",
                selection.content_id,
                "copied_from_place_id",
              );
              const [photos, posts] = await Promise.all([
                supabase
                  .from("photos")
                  .select("id,storage_path,caption,is_favorite,created_at")
                  .eq("site_type", "place")
                  .in("site_id", placeIds)
                  .eq("visibility", "public")
                  .order("is_favorite", { ascending: false })
                  .order("created_at", { ascending: false })
                  .limit(1),
                supabase
                  .from("instagram_embeds")
                  .select("id,url,caption,is_favorite,created_at")
                  .eq("site_type", "place")
                  .in("site_id", placeIds)
                  .eq("visibility", "public")
                  .order("is_favorite", { ascending: false })
                  .order("created_at", { ascending: false })
                  .limit(1),
              ]);
              const photo = photos.data?.[0];
              const post = posts.data?.[0];
              if (photo?.storage_path) {
                item = { ...item, storage_path: photo.storage_path, caption: photo.caption };
              } else if (post?.url) {
                item = { ...item, url: post.url, caption: post.caption, isPost: true };
              }
            }
          }
          if (type === "photo")
            item = (
              await supabase
                .from("photos")
                .select("id,storage_path,caption")
                .eq("id", selection.content_id)
                .eq("visibility", "public")
                .maybeSingle()
            ).data;
          if (type === "instagram")
            item = (
              await supabase
                .from("instagram_embeds")
                .select("id,url,caption")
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
            if (item) {
              const { data: avatarPhotos } = await supabase
                .from("photos")
                .select("storage_path")
                .eq("user_id", selection.content_id)
                .eq("visibility", "public")
                .order("created_at", { ascending: false })
                .limit(1000);
              const avatar = (avatarPhotos ?? []).find(
                (photo: any) =>
                  item.avatar_url &&
                  supabase.storage.from("travel-photos").getPublicUrl(photo.storage_path).data
                    .publicUrl === item.avatar_url,
              );
              if (avatar?.storage_path) item = { ...item, storage_path: avatar.storage_path };
            }
          }
          if (!item) return null;
          const storagePath = item.storage_path ?? null;
          let image = storagePath
            ? await getPhotoUrl(storagePath).catch(() => null)
            : (item.cover_url ?? item.avatar_url ?? null);
          if (image && !/^https?:\/\//i.test(image)) {
            image = await getPhotoUrl(image).catch(() => null);
          }
          return {
            id: selection.id,
            slot: selection.slot,
            content_type: type,
            content_id: selection.content_id,
            name:
              type === "passport"
                ? `Pasaporte digital de ${item.display_name ?? "viajero"}`
                : type === "profile"
                  ? `Favoritos de ${item.display_name ?? "viajero"}`
                  : (item.name ?? item.caption ?? "Contenido destacado"),
            image,
            url: item.url ?? null,
            storagePath,
            isPost: type === "instagram" || Boolean(item.isPost),
          } as FeaturedItem;
        }),
      );
      return result.filter(Boolean) as FeaturedItem[];
    },
  });
  return (
    <div
      className={
        darkHome
          ? "dark min-h-screen bg-background text-foreground"
          : "min-h-screen bg-background text-foreground"
      }
    >
      <style>{`
        @keyframes home-button-glow {
          0%, 78%, 100% { box-shadow: 0 0 0 rgba(255, 214, 140, 0); }
          86%, 94% { box-shadow: 0 0 18px rgba(255, 214, 140, 0.72); }
        }
        @keyframes home-button-ripple {
          from { opacity: 0.55; transform: translate(-50%, -50%) scale(0); }
          to { opacity: 0; transform: translate(-50%, -50%) scale(18); }
        }
        @keyframes home-button-red-pulse {
          0%, 100% { background-color: transparent; color: var(--cream); }
          45%, 55% { background-color: var(--primary); color: var(--primary-foreground); }
        }
      `}</style>
      <SiteHeader brand="Travesías" homeMenu />
      <section className="relative min-h-[100svh] w-full overflow-hidden">
        <img
          src={heroSrc}
          alt="Viajero contemplando un valle al atardecer"
          className="absolute inset-0 h-full w-full object-cover"
          width={1920}
          height={1080}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/60 via-ink/30 to-ink/85" />
        <div className="relative z-10 container mx-auto flex min-h-[100svh] flex-col justify-end px-6 pb-16 pt-28 md:pb-20">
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
          <HomeSearch data={homeData} />
          <div className="mt-6 flex flex-col items-stretch gap-3 md:flex-row md:flex-wrap md:items-center">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={!guideMediaUrl}
              onClick={() => setGuideOpen(true)}
              className="w-full border-cream/40 bg-white/5 text-cream hover:bg-white/15 hover:text-cream md:w-auto"
            >
              <FileText className="h-4 w-4" /> Qu&#xE9; te espera aqu&#xED;
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={scrollToMapamundi}
              className="w-full border-cream/40 bg-white/5 text-cream hover:bg-white/15 hover:text-cream md:w-auto"
            >
              <Globe2 className="h-4 w-4" /> Lo publicado por otros viajeros
            </Button>
            {welcomeAvailable && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => {
                  setMediaButtonRipple((current) => current + 1);
                  if (welcomeType === "route" && homeMediaSettings?.welcome_route) {
                    const route = homeMediaSettings.welcome_route.trim();
                    if (!isPublicWelcomeRoute(route, homeMediaSettings.welcome_route_format))
                      return;
                    if (homeMediaSettings.welcome_route_format === "url") {
                      window.location.assign(route);
                    } else {
                      void navigate({ to: route as never });
                    }
                    return;
                  }
                  if (welcomeType === "trip" && selectedWelcomeItem)
                    return void navigate({
                      to: "/explore/trips/$id",
                      params: { id: selectedWelcomeItem.id },
                    });
                  if (welcomeType === "city" && selectedWelcomeItem)
                    return void navigate({
                      to: "/explore/cities/$id",
                      params: { id: selectedWelcomeItem.id },
                      search: { placeId: undefined },
                    });
                  if (welcomeType === "place" && selectedWelcomeItem)
                    return void navigate({
                      to: "/explore/essential-places",
                      search: {
                        placeId: selectedWelcomeItem.id,
                        cityId: selectedWelcomeItem.city_id ?? undefined,
                      },
                    });
                  setMediaMaximized(false);
                  setMediaOpen(true);
                }}
                className="relative w-full overflow-hidden border-cream/40 bg-white/5 text-cream shadow-[0_0_0_rgba(255,214,140,0)] transition duration-200 hover:-translate-y-0.5 hover:bg-white/15 hover:text-cream hover:brightness-125 active:translate-y-0 active:scale-[0.99] md:w-auto"
                style={{
                  animation: homeMediaSettings?.button_pulse
                    ? "home-button-red-pulse 2.8s ease-in-out infinite"
                    : "home-button-glow 3s ease-in-out infinite",
                }}
              >
                {homeMediaSettings?.welcome_button_label || "Mensaje de bienvenida"}
                {mediaButtonRipple > 0 && (
                  <span
                    key={mediaButtonRipple}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cream/70"
                    style={{ animation: "home-button-ripple 500ms ease-out forwards" }}
                  />
                )}
              </Button>
            )}
          </div>
        </div>
      </section>

      {welcomeAvailable && (
        <Dialog open={mediaOpen} onOpenChange={setMediaOpen}>
          <DialogContent
            className={
              mediaMaximized ? "h-screen w-screen max-w-none rounded-none p-4" : "max-w-5xl"
            }
          >
            <DialogHeader className="flex-row items-center justify-between pr-8 text-left">
              <DialogTitle>
                {homeMediaSettings?.welcome_button_label || "Mensaje de bienvenida"}
              </DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setMediaMaximized((current) => !current)}
                  aria-label={
                    mediaMaximized ? "Salir de pantalla completa" : "Ver a pantalla completa"
                  }
                >
                  {mediaMaximized ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </Button>
                <DialogClose asChild>
                  <Button type="button" variant="outline" size="icon" aria-label="Cerrar">
                    <X className="h-4 w-4" />
                  </Button>
                </DialogClose>
              </div>
            </DialogHeader>
            <div
              className={`flex min-h-0 items-center justify-center overflow-auto rounded-lg bg-black/10 ${mediaMaximized ? "h-[calc(100vh-7rem)]" : "max-h-[70vh]"}`}
            >
              {welcomeType === "home_media" &&
              homeMedia &&
              homeMediaUrl &&
              homeMedia.media_type === "video" ? (
                <video src={homeMediaUrl} controls autoPlay className="max-h-full max-w-full" />
              ) : welcomeType === "home_media" && homeMediaUrl ? (
                <img
                  src={homeMediaUrl}
                  alt="Contenido destacado"
                  className="max-h-full max-w-full object-contain"
                />
              ) : welcomeType === "photo" && selectedWelcomeItem?.storage_path ? (
                <HeicImage
                  storagePath={selectedWelcomeItem.storage_path}
                  alt={selectedWelcomeItem.caption ?? "Fotografía pública"}
                  className="max-h-full max-w-full object-contain"
                />
              ) : welcomeType === "instagram" && selectedWelcomeItem?.url ? (
                <iframe
                  src={`${String(selectedWelcomeItem.url).replace(/\/$/, "")}/embed`}
                  title={selectedWelcomeItem.caption ?? "Post de Instagram"}
                  className="h-full min-h-[560px] w-full border-0 bg-white"
                />
              ) : welcomeType === "trip" && selectedWelcomeItem ? (
                <div className="max-w-xl space-y-4 p-8 text-center">
                  <h2 className="font-display text-3xl font-semibold">
                    {selectedWelcomeItem.name}
                  </h2>
                  {selectedWelcomeItem.description && (
                    <p className="text-muted-foreground">{selectedWelcomeItem.description}</p>
                  )}
                  <Button asChild>
                    <Link to="/explore/trips/$id" params={{ id: selectedWelcomeItem.id }}>
                      Ver viaje
                    </Link>
                  </Button>
                </div>
              ) : welcomeType === "city" && selectedWelcomeItem ? (
                <div className="max-w-xl space-y-4 p-8 text-center">
                  <h2 className="font-display text-3xl font-semibold">
                    {selectedWelcomeItem.name}
                  </h2>
                  <p className="text-muted-foreground">{selectedWelcomeItem.country}</p>
                  {selectedWelcomeItem.description && (
                    <p className="text-muted-foreground">{selectedWelcomeItem.description}</p>
                  )}
                  <Button asChild>
                    <Link
                      to="/explore/cities/$id"
                      params={{ id: selectedWelcomeItem.id }}
                      search={{ placeId: undefined }}
                    >
                      Ver ciudad
                    </Link>
                  </Button>
                </div>
              ) : welcomeType === "place" && selectedWelcomeItem ? (
                <div className="max-w-xl space-y-4 p-8 text-center">
                  <h2 className="font-display text-3xl font-semibold">
                    {selectedWelcomeItem.name}
                  </h2>
                  {selectedWelcomeItem.description && (
                    <p className="text-muted-foreground">{selectedWelcomeItem.description}</p>
                  )}
                  <Button asChild>
                    <Link
                      to="/explore/essential-places"
                      search={{
                        placeId: selectedWelcomeItem.id,
                        cityId: selectedWelcomeItem.city_id ?? undefined,
                      }}
                    >
                      Ver lugar
                    </Link>
                  </Button>
                </div>
              ) : (
                <p className="p-8 text-muted-foreground">No se pudo cargar el contenido.</p>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {guideMedia && guideMediaUrl && (
        <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
          <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Gu�a</DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78vh] items-center justify-center overflow-auto rounded-lg bg-black/10">
              {guideMedia.media_type === "video" ? (
                <video src={guideMediaUrl} controls autoPlay className="max-h-[75vh] max-w-full" />
              ) : (
                <img
                  src={guideMediaUrl}
                  alt="Gu�a"
                  className="max-h-[75vh] max-w-full object-contain"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      <main id="mapamundi" className="container mx-auto scroll-mt-0 px-6 pb-24 pt-10 md:pb-32">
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

        <HomeCounters data={homeData} />

        {featuredItems.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-5 text-center font-display text-2xl font-semibold text-foreground">
              Lo destacado de la semana
            </h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featuredItems.slice(0, 4).map((item, index) => {
                const target =
                  item.content_type === "city"
                    ? "/explore/cities/$id"
                    : item.content_type === "trip"
                      ? "/explore/trips/$id"
                      : item.content_type === "place"
                        ? "/explore/essential-places"
                        : item.content_type === "passport"
                          ? "/explore/countries"
                          : item.content_type === "profile"
                            ? "/explore/profile"
                            : null;
                const targetProps =
                  item.content_type === "city" || item.content_type === "trip"
                    ? { params: { id: item.content_id } }
                    : item.content_type === "place"
                      ? { search: { placeId: item.content_id } }
                      : item.content_type === "passport"
                        ? { search: { view: "passport", profileId: item.content_id } }
                        : item.content_type === "profile"
                          ? { search: { userId: item.content_id } }
                          : undefined;
                const inner =
                  item.isPost && item.url ? (
                    <iframe
                      src={`${item.url.replace(/\/$/, "")}/embed`}
                      title={item.name}
                      className="h-full w-full scale-[1.02] object-cover"
                    />
                  ) : item.content_type === "photo" && item.image ? (
                    <HeicImage
                      src={item.image}
                      alt={item.name}
                      className="h-full w-full object-cover"
                      loading="eager"
                    />
                  ) : item.storagePath ? (
                    <HeicImage
                      storagePath={item.storagePath}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : item.image ? (
                    <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-secondary text-4xl">
                      ✦
                    </div>
                  );
                const card = (
                  <div
                    className="relative aspect-[4/3] overflow-hidden rounded-xl border-4 border-white bg-white shadow-soft"
                    style={{ transform: `rotate(${index % 2 === 0 ? -1.2 : 1.2}deg)` }}
                  >
                    <div
                      className={
                        item.isPost ? "h-full w-full -translate-y-[13mm]" : "h-full w-full"
                      }
                    >
                      {inner}
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-white/95 px-3 py-2 text-center font-display text-sm font-semibold text-ink">
                      {item.name}
                    </div>
                  </div>
                );
                return target ? (
                  <Link key={item.id} to={target as any} {...(targetProps as any)}>
                    {card}
                  </Link>
                ) : (
                  <div key={item.id}>{card}</div>
                );
              })}
            </div>
          </section>
        )}

        <HomeFavorites data={homeData} />
        <HomeCountriesAndDay data={homeData} />
      </main>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        Travesías · Diario de viajes y experiencias
      </footer>
    </div>
  );
}

type HomeData = Awaited<ReturnType<typeof fetchHomePageData>>;

function HomeCounters({ data }: { data?: HomeData }) {
  const counters = [
    {
      icon: Globe2,
      label: "Países",
      value: data?.counters.countries,
      to: "/explore/countries",
      search: { view: "map" },
    },
    {
      icon: Plane,
      label: "Viajes",
      value: data?.counters.trips,
      to: "/explore/trips",
      search: undefined,
    },
    {
      icon: MapPin,
      label: "Ciudades",
      value: data?.counters.cities,
      to: "/explore/cities",
      search: undefined,
    },
    {
      icon: Landmark,
      label: "Lugares",
      value: data?.counters.places,
      to: "/explore/essential-places",
      search: undefined,
    },
  ] as const;
  return (
    <section
      aria-label="Mi mundo en cifras"
      className="mx-auto mt-10 grid max-w-4xl grid-cols-2 gap-3 md:grid-cols-4"
    >
      {counters.map(({ icon: Icon, label, value, to, search }) => (
        <Link
          key={label}
          to={to as never}
          search={search as never}
          className="group rounded-2xl border border-border bg-card p-5 text-center shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
        >
          <Icon className="mx-auto h-5 w-5 text-primary" />
          <span className="mt-2 block font-display text-3xl font-bold tabular-nums">
            {value == null ? "—" : value.toLocaleString("es-ES")}
          </span>
          <span className="mt-1 flex items-center justify-center gap-1 text-sm text-muted-foreground">
            {label}
            <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </span>
        </Link>
      ))}
    </section>
  );
}

function HomeSearch({ data }: { data?: HomeData }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | "place" | "restaurant" | "hotel">("all");
  const [essentialOnly, setEssentialOnly] = useState(false);
  const [withPhotoOnly, setWithPhotoOnly] = useState(false);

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
    const withPhoto = (row: any) =>
      !withPhotoOnly || Boolean(row.cover_url) || idx.photoSiteIds.has(row.id);

    const site = (kind: string, label: string, rows: any[]) =>
      rows
        .filter((r) => matches(r) && essential(r) && withPhoto(r))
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
        .filter((r) => matches(r) && essential(r) && withPhoto(r))
        .map((r) => ({
          key: `trip:${r.id}`,
          label: "Viaje",
          name: r.name,
          detail: (r.countries ?? []).join(", "),
          to: "/explore/trips/$id",
          params: { id: r.id },
          search: undefined,
        }));
    }
    function cityResults(rows: any[]) {
      return rows
        .filter((r) => matches(r) && essential(r) && withPhoto(r))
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
  }, [data, query, type, essentialOnly, withPhotoOnly]);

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
        <label className={`${inputClass} inline-flex cursor-pointer items-center gap-2`}>
          <input
            type="checkbox"
            checked={withPhotoOnly}
            onChange={(e) => setWithPhotoOnly(e.target.checked)}
          />
          Con foto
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

function FavoriteCard({
  title,
  icon: Icon,
  rows,
  render,
}: {
  title: string;
  icon: typeof Star;
  rows: any[];
  render: (row: any) => React.ReactNode;
}) {
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
        <Icon className="h-5 w-5 text-primary" /> {title}
      </h3>
      <ol className="mt-3 space-y-1.5 text-sm">
        {rows.map((row, index) => (
          <li key={row.id} className="flex min-w-0 items-baseline gap-2">
            <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">
              {index + 1}.
            </span>
            {render(row)}
          </li>
        ))}
      </ol>
    </section>
  );
}

function HomeFavorites({ data }: { data?: HomeData }) {
  if (!data) return null;
  const fav = data.favorites;
  const cityName = (row: any) => data.searchIndex.cityNameById.get(row.city_id);
  const siteLink = (row: any, kind: "place" | "restaurant" | "hotel") =>
    kind === "place" ? (
      <Link
        to="/explore/essential-places"
        search={{ placeId: row.id, cityId: row.city_id }}
        className="min-w-0 truncate hover:text-primary"
      >
        {row.name}
        {cityName(row) && <span className="text-muted-foreground"> · {cityName(row)}</span>}
      </Link>
    ) : row.city_id ? (
      <Link
        to="/explore/cities/$id"
        params={{ id: row.city_id }}
        search={{ placeId: undefined }}
        className="min-w-0 truncate hover:text-primary"
      >
        {row.name}
        {cityName(row) && <span className="text-muted-foreground"> · {cityName(row)}</span>}
      </Link>
    ) : (
      <span className="min-w-0 truncate">{row.name}</span>
    );
  return (
    <section className="mt-14" aria-label="Favoritos">
      <h2 className="text-center font-display text-3xl font-bold">Favoritos</h2>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        Primeros de cada lista de Profile, con su mismo criterio.
      </p>
      <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <FavoriteCard
          title="Viajes favoritos"
          icon={Plane}
          rows={fav.trips}
          render={(t) => (
            <Link
              to="/explore/trips/$id"
              params={{ id: t.id }}
              className="min-w-0 truncate hover:text-primary"
            >
              {t.name}
              {t.countries?.[0] && (
                <span className="text-muted-foreground"> · {t.countries[0]}</span>
              )}
            </Link>
          )}
        />
        <FavoriteCard
          title="Ciudades favoritas"
          icon={MapPin}
          rows={fav.cities}
          render={(c) => (
            <Link
              to="/explore/cities/$id"
              params={{ id: c.id }}
              search={{ placeId: undefined }}
              className="min-w-0 truncate hover:text-primary"
            >
              {c.name}
              {c.country && <span className="text-muted-foreground"> · {c.country}</span>}
            </Link>
          )}
        />
        <FavoriteCard
          title="Lugares favoritos"
          icon={Landmark}
          rows={fav.places}
          render={(r) => siteLink(r, "place")}
        />
        <FavoriteCard
          title="Restaurantes favoritos"
          icon={UtensilsCrossed}
          rows={fav.restaurants}
          render={(r) => siteLink(r, "restaurant")}
        />
        <FavoriteCard
          title="Hoteles favoritos"
          icon={BedDouble}
          rows={fav.hotels}
          render={(r) => siteLink(r, "hotel")}
        />
      </div>
    </section>
  );
}

function HomeCountriesAndDay({ data }: { data?: HomeData }) {
  if (!data) return null;
  return (
    <div className="mt-14 grid gap-5 lg:grid-cols-2">
      <section
        className="rounded-2xl border border-border bg-card p-6 shadow-soft"
        aria-label="Índice por país"
      >
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold">
          <Globe2 className="h-6 w-6 text-primary" /> Países visitados
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {data.counters.countries.toLocaleString("es-ES")} países en el diario.{" "}
          <Link
            to="/explore/countries"
            search={{ view: "map" } as never}
            className="font-medium text-primary hover:underline"
          >
            Ver el mapamundi
          </Link>
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {data.countries.map(({ country, cities }) => (
            <li key={country}>
              <Link
                to="/explore/countries/$country"
                params={{ country }}
                search={{ view: "map" } as never}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 py-1.5 text-sm transition hover:bg-secondary"
              >
                {country}
                <span className="tabular-nums text-muted-foreground">{cities}</span>
              </Link>
            </li>
          ))}
        </ul>
        {data.collections.length > 0 && (
          <>
            <h3 className="mt-6 font-display text-lg font-semibold">Colecciones</h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {data.collections.map(({ name, count }) => (
                <li key={name} className="rounded-full bg-secondary px-3 py-1.5 text-sm">
                  {name} <span className="tabular-nums text-muted-foreground">· {count}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="space-y-5">
        {data.oneDay && (
          <section
            className="rounded-2xl border border-border bg-card p-6 shadow-soft"
            aria-label="Si solo tienes un día"
          >
            <h2 className="font-display text-2xl font-bold">
              Si solo tienes un día en {data.oneDay.city.name}
            </h2>
            <ol className="mt-4 space-y-2 text-sm">
              {data.oneDay.places.map((place: any, index: number) => (
                <li key={place.id} className="flex items-baseline gap-3">
                  <span className="flex h-6 w-6 shrink-0 translate-y-1 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  <Link
                    to="/explore/essential-places"
                    search={{ placeId: place.id, cityId: place.city_id }}
                    className="font-medium hover:text-primary"
                  >
                    {place.name}
                  </Link>
                </li>
              ))}
            </ol>
            <Link
              to="/explore/cities/$id"
              params={{ id: data.oneDay.city.id }}
              search={{ placeId: undefined }}
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Ver {data.oneDay.city.name} <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        )}
        {data.onThisDay.length > 0 && (
          <section
            className="rounded-2xl border border-border bg-card p-6 shadow-soft"
            aria-label="Tal día como hoy"
          >
            <h2 className="font-display text-2xl font-bold">Tal día como hoy</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {data.onThisDay.map((trip: any) => (
                <li key={trip.id}>
                  <Link
                    to="/explore/trips/$id"
                    params={{ id: trip.id }}
                    className="font-medium hover:text-primary"
                  >
                    {trip.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    ·{" "}
                    {new Date(trip.start_date).toLocaleDateString("es-ES", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
