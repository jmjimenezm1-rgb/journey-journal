import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Compass } from "lucide-react";
import { useEffect, useState } from "react";

export function FloatingHeaderActions({
  showBack,
  showHome,
}: {
  showBack: boolean;
  showHome: boolean;
}) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > 72);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!visible || (!showBack && !showHome)) return null;

  const goBack = () => {
    if (window.history.length > 1) router.history.back();
    else router.navigate({ to: "/" });
  };

  return (
    <div className="fixed left-3 top-3 z-[70] flex items-center gap-2">
      {showBack && (
        <button
          type="button"
          onClick={goBack}
          aria-label="Volver a la pantalla anterior"
          title="Volver"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-lg backdrop-blur transition hover:bg-secondary"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
      )}
      {showHome && (
        <Link
          to="/"
          aria-label="Ir a Travesías"
          title="Travesías"
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background/95 px-3 text-sm font-medium text-foreground shadow-lg backdrop-blur transition hover:bg-secondary"
        >
          <Compass className="h-4 w-4 text-primary" />
          <span>Travesías</span>
        </Link>
      )}
    </div>
  );
}
