import { Link } from "@tanstack/react-router";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/BackButton";

export function SiteHeader() {
  return (
    <header className="absolute top-0 left-0 right-0 z-20">
      <div className="container mx-auto flex items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2 text-cream">
          <BackButton className="border-cream/40 text-cream hover:bg-white/10" />
          <Link to="/" className="flex items-center gap-2 text-cream">
            <Compass className="h-6 w-6" />
            <span className="font-display text-xl font-semibold tracking-tight">Atlas</span>
          </Link>
        </div>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost" className="text-cream hover:bg-white/10 hover:text-cream">
            <Link to="/login">Iniciar sesión</Link>
          </Button>
          <Button asChild>
            <Link to="/login" search={{ mode: "signup" }}>Empezar</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}