import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { Compass, LogOut, Shield, UserRound, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { BackButton } from "@/components/BackButton";

const NAV = [
  { to: "/dashboard", label: "Panel" },
  { to: "/trips", label: "Viajes" },
  { to: "/cities", label: "Ciudades" },
  { to: "/map", label: "Mapa" },
  { to: "/countries", label: "Países" },
  { to: "/gallery", label: "Galería" },
  { to: "/trip-generator", label: "Generador IA" },
  { to: "/ai-hub", label: "AI Hub" },
  { to: "/profile", label: "Perfil" },
] as const;

export function AppHeader() {
  const navigate = useNavigate();
  const router = useRouter();
  const currentPath = useRouterState({ select: (state) => state.location.pathname });
  const isDashboard = currentPath === "/dashboard";
  const { data: isAdmin } = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return false;
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
      return !!data;
    },
  });
  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["pending-access-requests-count", isAdmin],
    enabled: Boolean(isAdmin),
    queryFn: async () => (await supabase.from("access_requests").select("id", { count: "exact", head: true }).eq("status", "pending")).count ?? 0,
  });
  const logout = async () => {
    await supabase.auth.signOut();
    router.invalidate();
    toast.success("Sesión cerrada");
    navigate({ to: "/" });
  };
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-2">
          <BackButton />
          <Link to="/dashboard" className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" />
            <span className="font-display text-lg font-semibold">Atlas</span>
          </Link>
        </div>
        <nav className="hidden md:flex items-center gap-1">
          {NAV.filter((n) =>
            (n.to !== "/ai-hub" || isAdmin === true) &&
            (!isDashboard || (n.to !== "/dashboard" && n.to !== "/profile"))
          ).map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              activeProps={{ className: "rounded-md px-3 py-1.5 text-sm font-medium bg-secondary text-foreground" }}
            >
              {n.label}
            </Link>
          ))}
          {isAdmin && !isDashboard && (
            <>
              <Link to="/authorization" className="ml-1 inline-flex items-center gap-1 rounded-md bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/15">
                <Settings className={`h-3.5 w-3.5 ${pendingCount > 0 ? "text-red-500" : ""}`} /> Autorizaciones{pendingCount > 0 ? ` (${pendingCount})` : ""}
              </Link>
              <Link to="/admin" className="ml-1 inline-flex items-center gap-1 rounded-md bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary/15">
                <Shield className="h-3.5 w-3.5" /> Admin
              </Link>
            </>
          )}
        </nav>
        <div className="flex items-center gap-1">
          {!isDashboard && <Link
            to="/profile"
            aria-label="Ir a mi perfil"
            title="Mi perfil"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-input text-primary transition hover:bg-secondary"
          >
            <UserRound className="h-4 w-4" />
          </Link>}
          {isAdmin && !isDashboard && (
            <Link
              to="/authorization"
              aria-label="Solicitudes de autorización"
              title="Solicitudes de autorización"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition hover:bg-secondary ${pendingCount > 0 ? "border-red-400 text-red-500" : "border-input text-primary"}`}
            >
              <Settings className="h-4 w-4" />
            </Link>
          )}
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut className="h-4 w-4" /> Salir
          </Button>
        </div>
      </div>
    </header>
  );
}
