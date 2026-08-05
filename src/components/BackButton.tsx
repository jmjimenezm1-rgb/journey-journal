import { useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** Botón global para volver a la pantalla anterior. */
export function BackButton({ className }: { className?: string }) {
  const router = useRouter();
  const goBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.history.back();
    else router.navigate({ to: "/" });
  };
  return (
    <button
      type="button"
      onClick={goBack}
      aria-label="Volver a la pantalla anterior"
      title="Volver"
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-input text-current transition hover:bg-secondary",
        className,
      )}
    >
      <ArrowLeft className="h-4 w-4" />
    </button>
  );
}
