import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Camera,
  Compass,
  Globe2,
  Landmark,
  MapPin,
  Menu,
  MessageCircle,
  Plane,
  Satellite,
  Settings,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BackButton } from "@/components/BackButton";
import { FloatingHeaderActions } from "@/components/FloatingHeaderActions";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Opciones públicas actuales, en el orden del menú desplegable de portada. */
export const PUBLIC_MENU_ITEMS = [
  { icon: Globe2, label: "Países y mapa", to: "/explore/countries" },
  { icon: Plane, label: "Viajes", to: "/explore/trips" },
  { icon: MapPin, label: "Ciudades", to: "/explore/cities" },
  { icon: Landmark, label: "Lugares imprescindibles", to: "/explore/essential-places" },
  { icon: Camera, label: "Galería", to: "/explore/gallery" },
  { icon: UserRound, label: "Estadísticas", to: "/explore/profile" },
  { icon: Satellite, label: "Vista satelital", to: "/world" },
  {
    icon: BookOpen,
    label: "Pasaporte digital",
    to: "/explore/countries",
    search: { view: "passport" },
  },
  { icon: MessageCircle, label: "Comentarios", to: "/comments" },
] as const;

export function SiteHeader({
  showBack = true,
  brand = "Travesías",
  showComments = false,
  showPassport = false,
  backClassName,
  brandClassName,
  homeMenu = false,
}: {
  showBack?: boolean;
  brand?: string;
  showComments?: boolean;
  showPassport?: boolean;
  backClassName?: string;
  brandClassName?: string;
  /**
   * Cabecera de la portada: primero el desplegable «Menú» con todas las
   * opciones públicas y después «Inicio», único acceso a la zona privada.
   */
  homeMenu?: boolean;
}) {
  const { data: floatingSettings } = useQuery({
    queryKey: ["floating-header-settings"],
    queryFn: async () => {
      const { data } = await (supabase.from("home_media_settings") as any)
        .select("floating_back_enabled,floating_home_enabled")
        .eq("id", true)
        .maybeSingle();
      return data ?? { floating_back_enabled: false, floating_home_enabled: false };
    },
  });

  const { data: hasSession = false } = useQuery({
    queryKey: ["home-header-session"],
    enabled: homeMenu,
    queryFn: async () => Boolean((await supabase.auth.getSession()).data.session),
  });

  if (homeMenu) {
    const triggerClass =
      "inline-flex items-center gap-2 rounded-full border border-cream/40 bg-ink/25 px-4 py-2 text-sm font-medium text-cream backdrop-blur transition hover:bg-ink/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream/70";
    return (
      <header className="absolute top-0 left-0 right-0 z-20">
        <div className="container mx-auto flex items-center gap-2 px-4 py-5 sm:gap-3 sm:px-6">
          <DropdownMenu>
            <DropdownMenuTrigger className={triggerClass} aria-label="Abrir menú">
              <Menu className="h-4 w-4" />
              Menú
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              {PUBLIC_MENU_ITEMS.map((item) => (
                <DropdownMenuItem key={item.label} asChild>
                  <Link to={item.to as never} search={(item as any).search}>
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger className={triggerClass} aria-label="Inicio, zona privada">
              Inicio
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              {(
                [
                  { label: "Inicio de mi cuenta", destination: "/dashboard" },
                  { label: "Admin", destination: "/admin" },
                  { label: "Profile", destination: "/profile" },
                ] as const
              ).map(({ label, destination }) => (
                <DropdownMenuItem key={destination} asChild>
                  {hasSession ? (
                    <Link
                      to={destination as never}
                      search={
                        (destination === "/dashboard"
                          ? { start: false, allowEmpty: false }
                          : destination === "/profile"
                            ? { open: false }
                            : undefined) as never
                      }
                    >
                      {destination === "/admin" && <Settings className="h-4 w-4" />}
                      {label}
                    </Link>
                  ) : (
                    <Link to="/login" search={{ mode: "signin", redirect: destination }}>
                      {destination === "/admin" && <Settings className="h-4 w-4" />}
                      {label}
                    </Link>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Link
            to="/comments"
            search={{ cityId: undefined, tripId: undefined } as never}
            className={`${triggerClass} px-3`}
            aria-label="Comentarios"
            title="Comentarios"
          >
            <MessageCircle className="h-4 w-4" />
          </Link>

          <Link
            to="/"
            className="ml-auto flex items-center gap-2 text-cream"
            aria-label="Travesías, página de inicio"
          >
            <Compass className="h-6 w-6" />
            <span className="font-display text-xl font-semibold tracking-tight">{brand}</span>
          </Link>
        </div>
      </header>
    );
  }

  return (
    <>
      <FloatingHeaderActions
        showBack={Boolean(floatingSettings?.floating_back_enabled)}
        showHome={Boolean(floatingSettings?.floating_home_enabled)}
      />
      <header className="absolute top-0 left-0 right-0 z-20">
        <div className="container mx-auto flex items-center justify-between px-6 py-5">
          <div className="flex items-center gap-2 text-cream">
            {showBack && (
              <BackButton
                className={backClassName ?? "border-cream/40 text-cream hover:bg-white/10"}
              />
            )}
            <Link to="/" className={`flex items-center gap-2 ${brandClassName ?? "text-cream"}`}>
              <Compass className="h-6 w-6" />
              <span className="font-display text-xl font-semibold tracking-tight">{brand}</span>
            </Link>
          </div>
          <nav className="ml-auto -mr-2 flex items-center gap-0 sm:gap-2">
            {showComments && (
              <Button
                asChild
                variant="ghost"
                className="px-1 text-cream hover:bg-white/10 hover:text-cream sm:px-3"
              >
                <Link
                  to="/comments"
                  search={{ cityId: undefined, tripId: undefined }}
                  aria-label="Deja tus comentarios"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">Deja tus comentarios</span>
                </Link>
              </Button>
            )}
            {showPassport && (
              <Button
                asChild
                variant="ghost"
                className="px-1 text-cream hover:bg-white/10 hover:text-cream sm:px-3"
              >
                <Link
                  to="/explore/countries"
                  search={{ view: "passport" } as any}
                  aria-label="Nuestro pasaporte"
                  title="Nuestro pasaporte"
                >
                  <BookOpen className="h-4 w-4" />
                  <span className="hidden sm:inline">Nuestro pasaporte</span>
                </Link>
              </Button>
            )}
            <Button asChild>
              <Link to="/login" search={{ mode: "signup" }}>
                Empezar
              </Link>
            </Button>
          </nav>
        </div>
      </header>
    </>
  );
}
