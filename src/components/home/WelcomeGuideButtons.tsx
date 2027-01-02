/**
 * Botones «bienvenida» y «ver» (guía) de la portada original, reutilizados
 * en la portada nueva con la misma parametrización existente en Admin:
 * literal y contenido de bienvenida en `home_media_settings`
 * (welcome_button_label / welcome_content_type / welcome_content_id /
 * welcome_route / welcome_route_format / button_pulse) y media de
 * `home_media` marcada «Inicio» (show_on_home) o «Guía» (show_in_guide),
 * con destino web/móvil. Sin parámetros nuevos.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileText, Maximize2, Minimize2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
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

export function WelcomeGuideButtons() {
  const navigate = useNavigate();
  const [displayTarget, setDisplayTarget] = useState<"web" | "mobile">("web");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaMaximized, setMediaMaximized] = useState(false);
  const [mediaButtonRipple, setMediaButtonRipple] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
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

  if (!welcomeAvailable && !guideMediaUrl) return null;

  return (
    <>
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
      <div className="mt-6 flex flex-col items-stretch gap-3 md:flex-row md:flex-wrap md:items-center">
        {guideMediaUrl && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setGuideOpen(true)}
            className="w-full border-cream/40 bg-white/5 text-cream hover:bg-white/15 hover:text-cream md:w-auto"
          >
            <FileText className="h-4 w-4" /> Qué te espera aquí
          </Button>
        )}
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
                  to: "/explore/trip-overview/$id",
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
                    <Link to="/explore/trip-overview/$id" params={{ id: selectedWelcomeItem.id }}>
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
              <DialogTitle>Guía</DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78vh] items-center justify-center overflow-auto rounded-lg bg-black/10">
              {guideMedia.media_type === "video" ? (
                <video src={guideMediaUrl} controls autoPlay className="max-h-[75vh] max-w-full" />
              ) : (
                <img
                  src={guideMediaUrl}
                  alt="Guía"
                  className="max-h-[75vh] max-w-full object-contain"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
