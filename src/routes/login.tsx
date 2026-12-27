import { createFileRoute, Link, useNavigate, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Compass } from "lucide-react";
import { toast } from "sonner";
import {
  executePendingPublicCopy,
  findPublicCopyMatches,
  takePendingPublicCopy,
  type PendingPublicCopy,
  type PublicCopyMatch,
} from "@/lib/public-copy";
import { PublicCopyReviewDialog } from "@/components/PublicCopyReviewDialog";
import {
  loginRedirectNavigateOptions,
  rememberLoginRedirect,
  safeLoginRedirect,
  takeRememberedLoginRedirect,
} from "@/lib/login-redirect";

const searchSchema = z.object({
  mode: z.enum(["signin", "signup"]).optional(),
  // Destino privado tras el login (menú «Inicio» de la portada). Solo se
  // aceptan rutas internas de la lista blanca de `@/lib/login-redirect`.
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Acceder · Travesías" },
      { name: "description", content: "Inicia sesión o crea tu cuenta en Travesías." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { mode, redirect: redirectParam } = Route.useSearch();
  const redirectDestination = safeLoginRedirect(redirectParam);
  const navigate = useNavigate();
  const [isSignup, setIsSignup] = useState(mode === "signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingCopy, setPendingCopy] = useState<PendingPublicCopy | null>(null);
  const [pendingMatches, setPendingMatches] = useState<PublicCopyMatch[]>([]);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const handledUserId = useRef<string | null>(null);

  useEffect(() => {
    setIsSignup(mode === "signup");
  }, [mode]);

  useEffect(() => {
    const finishAuthentication = async (user: { id: string }) => {
      if (handledUserId.current === user.id) return;
      handledUserId.current = user.id;
      const { data: accessRole } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .in("role", ["admin", "collaborator", "reader"])
        .limit(1)
        .maybeSingle();
      if (!accessRole) {
        toast.message("Tu cuenta está pendiente de autorización");
        await navigate({ to: "/", replace: true });
        return;
      }
      const destination = redirectDestination ?? takeRememberedLoginRedirect();
      if (destination) {
        await navigate(loginRedirectNavigateOptions(destination) as never);
        return;
      }
      const pending = takePendingPublicCopy();
      if (!pending) {
        await navigate({
          to: "/dashboard",
          replace: true,
          search: { start: false, allowEmpty: false },
        });
        return;
      }
      try {
        const matches = await findPublicCopyMatches(pending, user.id);
        if (matches.length > 0) {
          setPendingCopy(pending);
          setPendingMatches(matches);
          setPendingUserId(user.id);
          return;
        }
        const newId = await executePendingPublicCopy(pending, user.id);
        toast.success(
          pending.kind === "city" ? "Ciudad copiada en tu perfil" : "Viaje copiado en tu perfil",
        );
        await navigate({
          to: pending.kind === "city" ? "/cities/$id" : "/trips/$id",
          params: { id: newId } as any,
          replace: true,
        });
      } catch (error: any) {
        toast.error(error?.message ?? "No se pudo copiar el contenido");
        await navigate({
          to: "/dashboard",
          replace: true,
          search: { start: false, allowEmpty: false },
        });
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_IN" && s?.user) void finishAuthentication(s.user);
    });
    const isOAuthCallback =
      window.location.search.includes("code=") || window.location.hash.includes("access_token=");
    if (isOAuthCallback) {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session?.user) void finishAuthentication(data.session.user);
      });
    }
    return () => subscription.unsubscribe();
  }, [navigate, redirectDestination]);

  const confirmPendingCopy = async (newSourceIds: string[]) => {
    if (!pendingCopy || !pendingUserId) return;
    setReviewLoading(true);
    try {
      const newId = await executePendingPublicCopy(pendingCopy, pendingUserId, { newSourceIds });
      toast.success(
        pendingCopy.kind === "city" ? "Ciudad copiada en tu perfil" : "Viaje copiado en tu perfil",
      );
      await navigate({
        to: pendingCopy.kind === "city" ? "/cities/$id" : "/trips/$id",
        params: { id: newId } as any,
        replace: true,
      });
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo copiar el contenido");
    } finally {
      setReviewLoading(false);
      setPendingCopy(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin, data: { display_name: displayName } },
        });
        if (error) throw error;
        toast.success("¡Cuenta creada! Revisa tu email para confirmar.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Bienvenido de vuelta");
        await navigate(loginRedirectNavigateOptions(redirectDestination ?? "/dashboard") as never);
      }
    } catch (err: any) {
      toast.error(err.message || "Algo ha ido mal");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    rememberLoginRedirect(redirectDestination);
    const res = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: redirectDestination
        ? `${window.location.origin}/login?redirect=${encodeURIComponent(redirectDestination)}`
        : `${window.location.origin}/login`,
      extraParams: { prompt: "select_account" },
    });
    if (res.error) {
      toast.error("No se pudo iniciar sesión con Google");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/50">
      <div className="container mx-auto flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 flex items-center justify-center gap-2 text-primary">
            <Compass className="h-6 w-6" />
            <span className="font-display text-2xl font-semibold">Travesías</span>
          </Link>
          <div className="rounded-2xl border border-border bg-card p-8 shadow-warm">
            <h1 className="font-display text-3xl font-bold">
              {isSignup ? "Crea tu diario" : "Bienvenido de vuelta"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {isSignup
                ? "Empieza a documentar tus viajes en segundos."
                : "Continúa con tu próximo capítulo."}
            </p>

            <Button
              type="button"
              variant="outline"
              className="mt-6 w-full"
              onClick={handleGoogle}
              disabled={loading}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.83z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
                />
              </svg>
              Continuar con Google
            </Button>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-xs uppercase tracking-wider text-muted-foreground">
                o con email
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignup && (
                <div>
                  <Label htmlFor="name">Nombre</Label>
                  <Input
                    id="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
              )}
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={255}
                  required
                />
              </div>
              <div>
                <Label htmlFor="password">Contraseña</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  maxLength={72}
                  required
                />
              </div>
              <Button type="submit" className="w-full shadow-warm" disabled={loading}>
                {loading ? "..." : isSignup ? "Crear cuenta" : "Iniciar sesión"}
              </Button>
            </form>

            <PublicCopyReviewDialog
              kind={pendingCopy?.kind ?? "city"}
              matches={pendingMatches}
              open={Boolean(pendingCopy)}
              loading={reviewLoading}
              onOpenChange={(open) => {
                if (!open && !reviewLoading) setPendingCopy(null);
              }}
              onConfirm={confirmPendingCopy}
            />
            <button
              onClick={() => setIsSignup(!isSignup)}
              className="mt-6 w-full text-center text-sm text-muted-foreground hover:text-foreground"
            >
              {isSignup ? "¿Ya tienes cuenta? Inicia sesión" : "¿Nuevo aquí? Crea una cuenta"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
