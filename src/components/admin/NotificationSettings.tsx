import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function NotificationSettings() {
  const [email, setEmail] = useState("");
  const [signups, setSignups] = useState(true);
  const [comments, setComments] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void supabase
      .from("admin_notification_settings")
      .select("*")
      .eq("id", true)
      .maybeSingle()
      .then(({ data }) => {
        setEmail(data?.recipient_email ?? "jmjimenezm1@gmail.com");
        setSignups(data?.notify_signups ?? true);
        setComments(data?.notify_comments ?? true);
        setLoading(false);
      });
  }, []);

  const save = async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value)) return toast.error("Introduce un correo válido");
    setSaving(true);
    const { error } = await supabase.from("admin_notification_settings").upsert({
      id: true,
      recipient_email: value,
      notify_signups: signups,
      notify_comments: comments,
    });
    setSaving(false);
    if (error) toast.error(error.message);
    else toast.success("Correo de avisos guardado");
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-center gap-3">
        <Mail className="h-5 w-5 text-primary" />
        <h2 className="font-display text-xl font-semibold">Avisos por correo</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Cuenta que recibe los avisos de nuevas altas de usuario y nuevos comentarios. Aplica a
        todos los usuarios.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Correo del administrador</span>
          <input
            type="email"
            value={email}
            disabled={loading}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-input bg-background px-3 py-2"
          />
        </label>
        <button
          type="button"
          onClick={() => void save()}
          disabled={loading || saving}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={signups} onChange={(e) => setSignups(e.target.checked)} />
          Avisar de altas de usuario
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={comments} onChange={(e) => setComments(e.target.checked)} />
          Avisar de nuevos comentarios
        </label>
      </div>
    </section>
  );
}
