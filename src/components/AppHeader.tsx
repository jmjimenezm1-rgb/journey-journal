import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { BookOpen, Compass, FileText, LogOut, UserRound, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BackButton } from "@/components/BackButton";
import { hasAiAccess } from "@/lib/ai-access";
import { FloatingHeaderActions } from "@/components/FloatingHeaderActions";

const NAV = [
  { to: "/countries", label: "Países" },
  { to: "/trips", label: "Viajes" },
  { to: "/cities", label: "Ciudades" },
  { to: "/essential-places", label: "Lugares" },
  { to: "/gallery", label: "Galería" },
  { to: "/trip-generator", label: "Nuevas rutas" },
  { to: "/map", label: "Mapa" },
  { to: "/ai-hub", label: "AI Hub" },
] as const;

export function AppHeader() {
  const [guideOpen, setGuideOpen] = useState(false);
  const [displayTarget, setDisplayTarget] = useState<"web" | "mobile">("web");
  const navigate = useNavigate();
  const router = useRouter();
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const updateTarget = () => setDisplayTarget(mediaQuery.matches ? "mobile" : "web");
    updateTarget();
    mediaQuery.addEventListener("change", updateTarget);
    return () => mediaQuery.removeEventListener("change", updateTarget);
  }, []);
  const { data: isAdmin } = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return false;
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
      return !!data;
    },
  });
  const { data: canUseAi = false } = useQuery({
    queryKey: ["can-use-ai"],
    queryFn: hasAiAccess,
  });
  const { data: guideMedia } = useQuery({
    queryKey: ["home-media-guide", displayTarget],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,display_target,created_at")
        .eq("show_in_guide", true)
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
  const logout = async () => {
    await supabase.auth.signOut();
    router.invalidate();
    toast.success("Sesión cerrada");
    navigate({ to: "/" });
  };
  return (
    <>
    <FloatingHeaderActions
      showBack={Boolean(floatingSettings?.floating_back_enabled)}
      showHome={Boolean(floatingSettings?.floating_home_enabled)}
    />
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-2">
          <BackButton />
          <Link to="/dashboard" className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" />
            <span className="font-display text-lg font-semibold">Travesías</span>
          </Link>
        </div>
        <nav className="hidden md:flex items-center gap-1">
          {NAV.filter(
            (n) =>
              (n.to !== "/ai-hub" || isAdmin === true) && (n.to !== "/trip-generator" || canUseAi),
          ).map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              activeProps={{
                className:
                  "rounded-md px-3 py-1.5 text-sm font-medium bg-secondary text-foreground",
              }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link
            to="/profile"
            search={{ open: false }}
            aria-label="Ir a mi perfil"
            title="Mi perfil"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input text-primary transition hover:bg-secondary"
          >
            <UserRound className="h-4 w-4" />
          </Link>
          {guideMedia && (
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="Abrir guía"
              title="Abrir guía"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input text-primary transition hover:bg-secondary"
            >
              <FileText className="h-4 w-4" />
            </button>
          )}
          <Link
            to="/countries"
            search={{ view: "passport" } as any}
            aria-label="Abrir pasaporte digital"
            title="Pasaporte digital"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input text-primary transition hover:bg-secondary"
          >
            <BookOpen className="h-4 w-4" />
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              aria-label="Administración"
              title="Administración"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input text-primary transition hover:bg-secondary"
            >
              <Settings className="h-4 w-4" />
            </Link>
          )}
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut className="h-4 w-4" /> Salir
          </Button>
        </div>
      </div>
      {guideMedia && (
        <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
          <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Guía</DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78vh] items-center justify-center overflow-auto rounded-lg bg-black/10">
              {guideMedia.media_type === "video" ? (
                <video
                  src={
                    supabase.storage.from("home-media").getPublicUrl(guideMedia.storage_path).data
                      .publicUrl
                  }
                  controls
                  className="max-h-[75vh] max-w-full"
                />
              ) : (
                <img
                  src={
                    supabase.storage.from("home-media").getPublicUrl(guideMedia.storage_path).data
                      .publicUrl
                  }
                  alt="Guía"
                  className="max-h-[75vh] max-w-full object-contain"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </header>
    </>
  );
}
