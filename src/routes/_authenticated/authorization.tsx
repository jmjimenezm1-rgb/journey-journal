import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ShieldCheck, UserCheck, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/authorization")({
  head: () => ({ meta: [{ title: "Autorizaciones · Atlas" }] }),
  beforeLoad: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/" });
  },
  component: AuthorizationPage,
});

function AuthorizationPage() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data: requests, isLoading } = useQuery({
    queryKey: ["access-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("access_requests").select("*").order("status").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const review = async (id: string, decision: "approved" | "rejected", role?: "admin" | "collaborator") => {
    setBusy(id);
    const { error } = await supabase.rpc("review_access_request", {
      _request_id: id,
      _decision: decision,
      ...(role ? { _role: role } : {}),
    });
    setBusy(null);
    if (error) toast.error(error.message);
    else {
      toast.success(decision === "approved" ? "Acceso autorizado" : "Solicitud rechazada");
      qc.invalidateQueries({ queryKey: ["access-requests"] });
      qc.invalidateQueries({ queryKey: ["pending-access-requests-count"] });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <ShieldCheck className="h-6 w-6 text-primary" />
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Administración</p>
          <h1 className="font-display text-4xl font-bold">Solicitudes de autorización</h1>
          <p className="mt-1 text-sm text-muted-foreground">Autoriza el acceso normal o de administrador a las nuevas cuentas.</p>
        </div>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Cargando solicitudes…</p> : requests?.length ? (
        <div className="space-y-3">
          {requests.map((request: any) => (
            <article key={request.id} className="rounded-2xl border border-border bg-card p-5 shadow-soft">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-medium">{request.display_name || "Usuario sin nombre"}</p>
                  <p className="text-sm text-muted-foreground">{request.email || "Sin email"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(request.created_at).toLocaleString()} · {request.status}</p>
                </div>
                {request.status === "pending" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button disabled={busy === request.id} onClick={() => void review(request.id, "approved", "collaborator")}>
                      <UserCheck className="h-4 w-4" /> Acceso normal
                    </Button>
                    <Button variant="secondary" disabled={busy === request.id} onClick={() => void review(request.id, "approved", "admin")}>
                      <ShieldCheck className="h-4 w-4" /> Administrador
                    </Button>
                    <Button variant="outline" disabled={busy === request.id} onClick={() => void review(request.id, "rejected")}>
                      <UserX className="h-4 w-4" /> Rechazar
                    </Button>
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">{request.granted_role === "admin" ? "Administrador" : request.granted_role === "collaborator" ? "Acceso normal" : "Sin acceso"}</span>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No hay solicitudes registradas.</p>}
    </div>
  );
}
