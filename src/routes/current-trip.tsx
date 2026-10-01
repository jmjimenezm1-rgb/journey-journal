import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/current-trip")({
  head: () => ({
    meta: [
      { title: "Viaje en curso · Atlas" },
      { name: "description", content: "Accede directamente al viaje que estás realizando ahora mismo." },
      { property: "og:title", content: "Viaje en curso · Atlas" },
      { property: "og:description", content: "Accede directamente al viaje que estás realizando ahora mismo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: CurrentTripRedirect,
});

function CurrentTripRedirect() {
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) { navigate({ to: "/login", replace: true }); return; }
      const pick = async (status: "ongoing" | "planned") => {
        const { data } = await supabase
          .from("trips")
          .select("id")
          .eq("user_id", user.id)
          .eq("status", status)
          .order("start_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(1);
        return data?.[0]?.id as string | undefined;
      };
      const id = (await pick("ongoing")) ?? (await pick("planned"));
      if (cancelled) return;
      if (id) navigate({ to: "/trips/$id", params: { id }, replace: true });
      else navigate({ to: "/trips", replace: true });
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  return <p className="p-8 text-muted-foreground">Buscando tu viaje en curso…</p>;
}
