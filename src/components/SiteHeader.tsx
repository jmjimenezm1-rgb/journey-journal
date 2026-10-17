import { Link } from "@tanstack/react-router";
import { BookOpen, Compass, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/BackButton";
import { FloatingHeaderActions } from "@/components/FloatingHeaderActions";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function SiteHeader({
  showBack = true,
  brand = "Travesías",
  showComments = false,
  showPassport = false,
  backClassName,
  brandClassName,
}: {
  showBack?: boolean;
  brand?: string;
  showComments?: boolean;
  showPassport?: boolean;
  backClassName?: string;
  brandClassName?: string;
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
