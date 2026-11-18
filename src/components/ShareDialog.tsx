import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

type ResourceType = "trip" | "city" | "photo" | "place" | "restaurant" | "hotel";

type Grantee = { id: string; grantee_user_id: string; display_name: string | null };

export function ShareDialog({
  open,
  onOpenChange,
  resourceType,
  resourceId,
  ownerUserId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  resourceType: ResourceType;
  resourceId: string;
  ownerUserId: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; display_name: string | null }[]>([]);
  const [shares, setShares] = useState<Grantee[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase
      .from("resource_access")
      .select("id, grantee_user_id")
      .eq("resource_type", resourceType)
      .eq("resource_id", resourceId);
    const rows = (data ?? []) as { id: string; grantee_user_id: string }[];
    if (rows.length === 0) {
      setShares([]);
      return;
    }
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", rows.map((r) => r.grantee_user_id));
    setShares(
      rows.map((r) => ({
        id: r.id,
        grantee_user_id: r.grantee_user_id,
        display_name: profs?.find((p) => p.id === r.grantee_user_id)?.display_name ?? null,
      })),
    );
  };

  useEffect(() => {
    if (open) load();
  }, [open, resourceType, resourceId]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, display_name")
        .ilike("display_name", `%${q}%`)
        .neq("id", ownerUserId)
        .limit(8);
      setResults((data ?? []) as { id: string; display_name: string | null }[]);
    }, 250);
    return () => clearTimeout(t);
  }, [query, ownerUserId]);

  const grant = async (granteeId: string) => {
    setBusy(true);
    const { error } = await supabase.from("resource_access").insert({
      resource_type: resourceType,
      resource_id: resourceId,
      owner_user_id: ownerUserId,
      grantee_user_id: granteeId,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Acceso concedido");
    setQuery("");
    setResults([]);
    load();
  };

  const revoke = async (id: string) => {
    const { error } = await supabase.from("resource_access").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    load();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Compartir acceso</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Input
              placeholder="Buscar usuario por nombre…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {results.length > 0 && (
              <ul className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border bg-popover">
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => grant(r.id)}
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      {r.display_name ?? "(sin nombre)"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
              Con acceso ({shares.length})
            </p>
            {shares.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no has compartido este elemento.</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {shares.map((s) => (
                  <li key={s.id} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span>{s.display_name ?? s.grantee_user_id}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => revoke(s.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}