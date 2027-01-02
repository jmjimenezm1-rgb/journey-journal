/**
 * Portada original de Travesías, tal como estaba antes de la rama
 * `portada-nueva` (commit 320decb de `main`), conservada como vista
 * separada. Se muestra cuando en Admin se elige «Portada original»
 * en los parámetros de la portada; no mezclar con la portada nueva.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  MapPin,
  Globe2,
  Plane,
  Landmark,
  UserRound,
  BookOpen,
  Maximize2,
  Minimize2,
  X,
  Satellite,
  MessageCircle,
  FileText,
  Instagram,
} from "lucide-react";
import { useEffect, useState } from "react";
import heroImg from "@/assets/hero-travel.jpg";
import bgTrips from "@/assets/viajes.jpg";
import bgCities from "@/assets/ciudades.jpg";
import bgMap from "@/assets/paises.jpg";
import bgGallery from "@/assets/fotografias.jpg";
import bgRoutes from "@/assets/rutas.jpg";
import bgPlaces from "@/assets/lugares.jpg";
import bgPassport from "@/assets/pasaporte.png";
import bgSatellite from "@/assets/satelite.png";
import bgComments from "@/assets/comentarios.png";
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
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { getPhotoUrl } from "@/lib/photo-url";
import { resolveCopiedIds } from "@/lib/copied-media";
import { instagramEmbedUrl } from "@/lib/instagram";

type WelcomeContentType = "home_media" | "trip" | "city" | "place" | "photo" | "instagram" | "route";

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
  gallerySearch?: string | null;
};

export function OriginalHomePage() {
  const navigate = useNavigate();
  const [displayTarget, setDisplayTarget] = useState<"web" | "mobile">("web");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaMaximized, setMediaMaximized] = useState(false);
  const [mediaButtonRipple, setMediaButtonRipple] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [viewerItem, setViewerItem] = useState<FeaturedItem | null>(null);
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
      const { data: selections, error } = await (supabase as any).from("home_featured_content")
        .select("id,slot,content_type,content_id")
        .order("slot");
      if (error) throw error;
      const result = await Promise.all(
        (selections ?? []).map(async (selection: any) => {
          const type = selection.content_type;
          let item: any = null;
          if (type === "trip") {
            item = (await supabase.from("trips").select("id,name,cover_url").eq("id", selection.content_id).eq("visibility", "public").maybeSingle()).data;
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
            item = (await supabase.from("cities").select("id,name,cover_url").eq("id", selection.content_id).eq("visibility", "public").maybeSingle()).data;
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
            item = (await supabase.from("places").select("id,name,city_id,cover_url").eq("id", selection.content_id).eq("visibility", "public").maybeSingle()).data;
            if (item) {
              const placeIds = await resolveCopiedIds("places", selection.content_id, "copied_from_place_id");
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
          if (type === "photo") item = (await supabase.from("photos").select("id,storage_path,caption,site_name,city_name,trip_id").eq("id", selection.content_id).eq("visibility", "public").maybeSingle()).data;
          if (type === "instagram") item = (await supabase.from("instagram_embeds").select("id,url,caption,site_name,city_name,trip_id").eq("id", selection.content_id).eq("visibility", "public").maybeSingle()).data;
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
          if (!item) {
            // Igual que en la portada nueva: un destacado asignado no
            // desaparece en silencio si su contenido no se puede cargar.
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
            : item.cover_url ?? item.avatar_url ?? null;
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
                  : (clean(item.name) ??
                    clean(item.caption) ??
                    clean(item.site_name) ??
                    clean(item.city_name) ??
                    tripName ??
                    (type === "photo" ? "Fotografía destacada" : type === "instagram" ? "" : "Contenido destacado")),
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
    },
  });
  const quickAccessItems = [
    { icon: Globe2, label: "Países y mapa", to: "/explore/countries" as const },
    { icon: Plane, label: "Viajes", to: "/explore/trips" as const },
    { icon: MapPin, label: "Ciudades", to: "/explore/cities" as const },
    { icon: Landmark, label: "Lugares imprescindibles", to: "/explore/essential-places" as const },
    { icon: Camera, label: "Galería", to: "/explore/gallery" as const },
    { icon: UserRound, label: "Estadísticas", to: "/explore/profile" as const },
    { icon: Satellite, label: "Vista satelital", to: "/world" as const },
  ];
  const [activeQuickAccessIndex, setActiveQuickAccessIndex] = useState(0);
  useEffect(() => {
    if (!homeMediaSettings?.icon_menu_pulse) return;
    const timer = window.setInterval(() => {
      setActiveQuickAccessIndex((current) => (current + 1) % quickAccessItems.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [homeMediaSettings?.icon_menu_pulse, quickAccessItems.length]);

  return (
    <div className="min-h-screen bg-background">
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
      <SiteHeader brand="Travesías" showComments showPassport />
      <section className="relative h-[100svh] min-h-[640px] w-full overflow-hidden">
        <img
          src={heroImg}
          alt="Viajero contemplando un valle al atardecer"
          className="absolute inset-0 h-full w-full object-cover"
          width={1920}
          height={1080}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/60 via-ink/30 to-ink/85" />
        <div className="relative z-10 container mx-auto flex h-full flex-col justify-start px-6 pb-24 pt-28 md:justify-end md:pb-32 md:pt-0">
          <div className="mb-4 flex min-w-0 max-w-full items-center gap-2 rounded-full border border-cream/30 bg-white/5 px-3 py-1 text-cream/90 backdrop-blur sm:w-fit sm:gap-3 sm:px-4">
            <span className="min-w-0 shrink truncate text-[10px] uppercase tracking-[0.14em] sm:text-xs sm:tracking-[0.2em]">
              Diario de viajes<span className="hidden sm:inline"> · Edición 2026</span>
            </span>
            <div className="relative">
              <nav
                className="flex shrink-0 items-center gap-0.5 sm:gap-1"
                aria-label="Accesos rápidos"
              >
                {quickAccessItems.map(({ icon: Icon, label, to }, index) => (
                  <Link
                    key={label}
                    to={to}
                    aria-label={label}
                    title={label}
                    className={`relative inline-flex h-7 w-7 items-center justify-center rounded-full transition sm:h-8 sm:w-8 ${homeMediaSettings?.icon_menu_pulse && index === activeQuickAccessIndex ? "text-red-500" : "text-cream/85 hover:bg-white/15 hover:text-accent"}`}
                  >
                    {homeMediaSettings?.icon_menu_pulse && index === activeQuickAccessIndex && (
                      <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap bg-transparent text-[9px] text-white sm:text-[10px]">
                        {label}
                      </span>
                    )}
                    <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </Link>
                ))}
              </nav>
            </div>
          </div>
          <h1 className="font-display text-5xl font-bold leading-[1.05] text-cream md:text-7xl lg:text-[5.5rem] max-w-4xl">
            Cada viaje merece <span className="italic text-accent">ser contado</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-cream/85">
            He viajado lo suficiente para saber que uno de los lugares más bonitos del mundo está
            aquí, porque si se sabe mirar, en todos los sitios hay cosas hermosas.
          </p>
          <div className="mt-10 flex flex-col items-stretch gap-3 md:flex-row md:flex-wrap md:items-center">
            <Button asChild size="lg" className="w-full text-base shadow-warm md:w-auto">
              <Link to="/login" search={{ mode: "signup" }}>
                Crear mi diario
              </Link>
            </Button>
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
                    if (!isPublicWelcomeRoute(route, homeMediaSettings.welcome_route_format)) return;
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
                  src={instagramEmbedUrl(selectedWelcomeItem.url) ?? undefined}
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

      <section
        id="mapamundi"
        className="container mx-auto scroll-mt-0 px-6 pb-24 pt-8 md:pb-32 md:pt-10"
      >
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-medium uppercase tracking-[0.25em] text-primary">
            Cuaderno digital de nuestros viajeros
          </span>
          <h2 className="mt-4 font-display text-4xl font-bold md:text-5xl">
            Todo lo vivido, en un solo lugar
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Olvida las notas dispersas. Todos los viajes, las ciudades y experiencias para volver a
            vivirlos y compartirlos cuando quieras.
          </p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-6">
          {[
            {
              icon: Globe2,
              bg: bgMap,
              title: "Países y mapas",
              desc: "Visualiza dónde has estado y a dónde quieres ir.",
              to: "/explore/countries" as const,
            },
            {
              icon: Plane,
              bg: bgTrips,
              title: "Los viajes",
              desc: "Todas tus aventuras, las que viviste y las que est\u00e1n a punto de llegar.",
              to: "/explore/trips" as const,
            },
            {
              icon: MapPin,
              bg: bgCities,
              title: "Las ciudades",
              desc: "Fichas detalladas con los lugares y rutas a visitar.",
              to: "/explore/cities" as const,
            },
            {
              icon: Landmark,
              bg: bgPlaces,
              title: "Lugares imprescindibles",
              desc: "Descubre los lugares que no deberías perderte.",
              to: "/explore/essential-places" as const,
            },
            {
              icon: Camera,
              bg: bgGallery,
              title: "Las imágenes",
              desc: "Organiza miles de fotos por viaje, ciudad o categoría.",
              to: "/explore/gallery" as const,
            },
            {
              icon: Satellite,
              bg: bgSatellite,
              title: "Desde el satélite",
              desc: "Tus próximos destinos vistos desde el espacio.",
              to: "/world" as const,
            },
            {
              icon: BookOpen,
              bg: bgPassport,
              title: "Pasaporte digital",
              desc: "Accede a tu pasaporte de viajes.",
              to: "/explore/countries" as const,
              search: { view: "passport" } as any,
            },
            {
              icon: MessageCircle,
              bg: bgComments,
              title: "Tus comentarios",
              desc: "Deja tus comentarios en nuestra comunidad.",
              to: "/comments" as const,
            },
            // { icon: Map, bg: bgRoutes, title: "Nuevas rutas", desc: "Planifica tu próxima escapada.", to: "/trip-generator" as const},
          ].map((f, index) => (
            <Link
              key={f.title}
              to={f.to}
              search={(f as any).search}
              className={`group relative overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-1 hover:shadow-warm aspect-[16/9] lg:col-span-2 ${index === 3 ? "lg:col-start-2" : ""}`}
            >
              {/* Imagen de fondo que ocupa toda la tarjeta */}
              <img
                src={f.bg}
                alt={f.title}
                className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
              />

              {/* overlay para contraste */}
              <div className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/40 to-transparent" />

              {/* icono como badge */}
              <div className="absolute left-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-primary group-hover:text-accent-foreground transition-colors z-10">
                <f.icon className="h-5 w-5 drop-shadow-md" />
              </div>

              {/* contenido sobre la imagen (alineado abajo) */}
              <div className="relative z-10 flex h-full flex-col justify-end p-6 text-cream">
                <h3 className="font-display text-lg font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                  {f.title}
                </h3>
                <p className="mt-2 max-w-[95%] text-sm leading-relaxed text-cream/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                  {f.desc}
                </p>
              </div>
            </Link>
          ))}
        </div>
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
                            : "/explore/gallery";
                const targetProps =
                  item.content_type === "city" || item.content_type === "trip"
                    ? { params: { id: item.content_id } }
                    : item.content_type === "place"
                      ? { search: { placeId: item.content_id } }
                      : item.content_type === "passport"
                        ? { search: { view: "passport", profileId: item.content_id } }
                        : item.content_type === "profile"
                          ? { search: { userId: item.content_id } }
                          : {
                              search: {
                                q: item.gallerySearch ?? undefined,
                                type: item.content_type,
                              },
                            };
                const embedUrl = item.isPost ? instagramEmbedUrl(item.url) : null;
                const inner = embedUrl ? (
                  // Desplazar el marco hacia arriba esconde la cabecera
                  // de Instagram y deja ver la foto del post.
                  <iframe
                    src={embedUrl}
                    title={item.name}
                    loading="lazy"
                    scrolling="no"
                    className="pointer-events-none h-[calc(100%+54px)] w-full -translate-y-[54px] border-0 bg-white"
                  />
                ) : item.content_type === "photo" && item.image ? (
                  <HeicImage src={item.image} alt={item.name} className="h-full w-full object-cover" loading="eager" />
                ) : item.storagePath ? (
                  <HeicImage storagePath={item.storagePath} alt={item.name} className="h-full w-full object-cover" />
                ) : item.image ? (
                  <img src={item.image} alt={item.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center bg-secondary text-4xl">✦</div>
                );
                const card = (
                  <div
                    className="relative aspect-[4/3] overflow-hidden rounded-xl border-4 border-white bg-white shadow-soft"
                    style={{ transform: `rotate(${index % 2 === 0 ? -1.2 : 1.2}deg)` }}
                  >
                    <div className="h-full w-full">{inner}</div>
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-white/95 px-3 py-2 text-center font-display text-sm font-semibold text-ink">
                      {item.content_type === "instagram" && <Instagram className="h-4 w-4 shrink-0" />}
                      <span className="truncate">{item.name}</span>
                    </div>
                  </div>
                );
                // Instagram se abre en el visor, sin salir de la portada.
                if (item.content_type === "instagram" && item.url)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewerItem(item)}
                      aria-label={item.name ? `Ampliar publicación de Instagram: ${item.name}` : "Ampliar publicación de Instagram"}
                      className="block w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-xl"
                    >
                      {card}
                    </button>
                  );
                return target ? <Link key={item.id} to={target as any} {...(targetProps as any)}>{card}</Link> : <div key={item.id}>{card}</div>;
              })}
            </div>
          </section>
        )}
      </section>

      <section className="border-t border-border bg-secondary/40">
        <div className="container mx-auto flex flex-col items-center gap-6 px-6 py-20 text-center">
          <h2 className="font-display text-3xl font-bold md:text-4xl max-w-xl">
            Empieza tu próximo capítulo hoy
          </h2>
          <p className="max-w-lg text-muted-foreground">
            Crea una cuenta gratuita y empieza a documentar tus viajes en menos de un minuto.
          </p>
          <Button asChild size="lg" className="shadow-warm">
            <Link to="/login" search={{ mode: "signup" }}>
              Crear mi diario
            </Link>
          </Button>
        </div>
      </section>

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

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        Travesías · Diario de viajes y experiencias
      </footer>
    </div>
  );
}
