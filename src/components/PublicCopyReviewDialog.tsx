import { useMemo, useState } from "react";
import { AlertTriangle, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PublicCopyMatch } from "@/lib/public-copy";

export function PublicCopyReviewDialog({
  kind,
  matches,
  open,
  loading,
  onOpenChange,
  onConfirm,
}: {
  kind: "city" | "trip";
  matches: PublicCopyMatch[];
  open: boolean;
  loading?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (newSourceIds: string[]) => void;
}) {
  const uniqueMatches = useMemo(() => {
    const seen = new Set<string>();
    return matches.filter((match) => {
      const key = `${match.scope}:${match.sourceId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [matches]);
  const [newSourceIds, setNewSourceIds] = useState<string[]>([]);

  const toggle = (sourceId: string) => {
    setNewSourceIds((current) => current.includes(sourceId) ? current.filter((id) => id !== sourceId) : [...current, sourceId]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-primary" /> Coincidencias encontradas</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Se han encontrado nombres iguales o parecidos en tu perfil. Marca los elementos que quieras registrar también como nuevos.
          Los que dejes sin marcar se reutilizarán y no se duplicarán.
        </p>
        <div className="space-y-3">
          {uniqueMatches.map((match) => (
            <label key={`${match.scope}:${match.sourceId}`} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 hover:bg-secondary/40">
              <input type="checkbox" checked={newSourceIds.includes(match.sourceId)} onChange={() => toggle(match.sourceId)} className="mt-1 h-4 w-4 accent-[var(--primary)]" />
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{match.scope === "main" ? (kind === "city" ? "Ciudad" : "Viaje") : "Ciudad del itinerario"}: {match.sourceName}</span>
                <span className="block text-muted-foreground">Coincide con: {match.existingName}</span>
                <span className="mt-1 block text-xs text-primary">{newSourceIds.includes(match.sourceId) ? "Se registrará como nuevo" : "Se reutilizará el existente"}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>Cancelar</Button>
          <Button type="button" onClick={() => onConfirm(newSourceIds)} disabled={loading}><Copy className="h-4 w-4" /> {loading ? "Registrando." : "Continuar"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
