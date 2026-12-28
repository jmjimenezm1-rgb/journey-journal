import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { copyPublicCity, copyPublicTrip, findPublicCopyMatches, savePendingPublicCopy, type PendingPublicCopy, type PublicCopyMatch } from "@/lib/public-copy";
import { PublicCopyReviewDialog } from "@/components/PublicCopyReviewDialog";
import { Button } from "@/components/ui/button";

export function CopyPublicButton({ kind, id }: PendingPublicCopy) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [matches, setMatches] = useState<PublicCopyMatch[]>([]);

  const performCopy = async (newSourceIds: string[]) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const selection = { newSourceIds };
    const newId = kind === "city" ? await copyPublicCity(id, user.id, selection) : await copyPublicTrip(id, user.id, selection);
    toast.success(kind === "city" ? "Ciudad copiada en tu perfil" : "Viaje copiado en tu perfil");
    await navigate({ to: kind === "city" ? "/cities/$id" : "/trips/$id", params: { id: newId } as any });
  };

  const copy = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        savePendingPublicCopy({ kind, id });
        await navigate({ to: "/login", search: { mode: "signin" } });
        return;
      }
      const found = await findPublicCopyMatches({ kind, id }, user.id);
      if (found.length > 0) {
        setMatches(found);
        setReviewOpen(true);
        return;
      }
      await performCopy([id]);
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo copiar el contenido");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={copy} disabled={loading} data-pdf-hide className="inline-flex items-center gap-2">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
        {loading ? "Copiando..." : kind === "city" ? "Copiar ciudad a mi perfil" : "Copiar viaje a mi perfil"}
      </Button>
      <PublicCopyReviewDialog kind={kind} matches={matches} open={reviewOpen} loading={loading} onOpenChange={setReviewOpen}
        onConfirm={async (newSourceIds) => {
          setLoading(true);
          try { await performCopy(newSourceIds); }
          catch (error: any) { toast.error(error?.message ?? "No se pudo copiar el contenido"); }
          finally { setLoading(false); setReviewOpen(false); }
        }} />
    </>
  );
}
