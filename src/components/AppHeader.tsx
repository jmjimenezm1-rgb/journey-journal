import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Compass, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const NAV = [
  { to: "/dashboard", label: "Panel" },
  { to: "/trips", label: "Viajes" },
  { to: "/cities", label: "Ciudades" },
  { to: "/gallery", label: "Galería" },
  { to: "/profile", label: "Perfil" },
] as const;

export function AppHeader() {
  const navigate = useNavigate();
  const router = useRouter();
  const logout = async () => {
    await supabase.auth.signOut();
    router.invalidate();
    toast.success("Sesión cerrada");
    navigate({ to: "/" });
  };
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-6">
        <Link to="/dashboard" className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-primary" />
          <span className="font-display text-lg font-semibold">Atlas</span>
        </Link>
        <nav className="hidden md:flex items-center gap-1">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              activeProps={{ className: "rounded-md px-3 py-1.5 text-sm font-medium bg-secondary text-foreground" }}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <Button variant="ghost" size="sm" onClick={logout}>
          <LogOut className="h-4 w-4" /> Salir
        </Button>
      </div>
    </header>
  );
}