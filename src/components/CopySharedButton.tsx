import { useState } from "react";
import { Copy, Loader2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { copySharedCity, copySharedTrip } from "@/lib/public-copy";
import { Button } from "@/components/ui/button";

export function CopySharedButton({ kind, id, onCopied }: { kind: "city" | "trip"; id: string; onCopied?: () => void }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const copy = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (loading) return;
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Necesitas iniciar sesión para copiar este contenido.");
      const newId = kind === "city" ? await copySharedCity(id, user.id) : await copySharedTrip(id, user.id);
      onCopied?.();
      toast.success(kind === "city" ? "Ciudad copiada en tu perfil" : "Viaje copiado en tu perfil");
      await navigate({ to: kind === "city" ? "/cities/$id" : "/trips/$id", params: { id: newId } as any, search: kind === "city" ? { tab: undefined } as any : undefined as any });
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo copiar el contenido");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button type="button" size="sm" variant="outline" onClick={copy} disabled={loading} className="relative z-30 gap-1">
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
      {loading ? "Copiando…" : "Copiar a mi perfil"}
    </Button>
  );
}
