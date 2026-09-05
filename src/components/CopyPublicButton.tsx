import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  copyPublicCity,
  copyPublicTrip,
  savePendingPublicCopy,
  type PendingPublicCopy,
} from "@/lib/public-copy";
import { Button } from "@/components/ui/button";

export function CopyPublicButton({ kind, id }: PendingPublicCopy) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const copy = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        savePendingPublicCopy({ kind, id });
        await navigate({ to: "/login", search: { mode: "signin" } });
        return;
      }
      const newId = kind === "city" ? await copyPublicCity(id, user.id) : await copyPublicTrip(id, user.id);
      toast.success(kind === "city" ? "Ciudad copiada en tu perfil" : "Viaje copiado en tu perfil");
      await navigate({ to: kind === "city" ? "/cities/$id" : "/trips/$id", params: { id: newId } as any });
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo copiar el contenido");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button type="button" variant="outline" onClick={copy} disabled={loading} className="inline-flex items-center gap-2">
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
      {loading ? "Copiando…" : kind === "city" ? "Copiar ciudad a mi perfil" : "Copiar viaje a mi perfil"}
    </Button>
  );
}
