import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Shield, Users, Plane, MapPin, Image as ImageIcon } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin · Atlas" }] }),
  beforeLoad: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!data) throw redirect({ to: "/dashboard" });
  },
  component: AdminPage,
});

function AdminPage() {
  const { data: stats } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const [profiles, trips, cities, photos] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("trips").select("*", { count: "exact", head: true }),
        supabase.from("cities").select("*", { count: "exact", head: true }),
        supabase.from("photos").select("*", { count: "exact", head: true }),
      ]);
      return {
        users: profiles.count ?? 0,
        trips: trips.count ?? 0,
        cities: cities.count ?? 0,
        photos: photos.count ?? 0,
      };
    },
  });

  const { data: recent } = useQuery({
    queryKey: ["admin-recent"],
    queryFn: async () => {
      const [trips, users] = await Promise.all([
        supabase.from("trips").select("id,name,status,created_at,user_id").order("created_at", { ascending: false }).limit(10),
        supabase.from("profiles").select("id,display_name,country,created_at").order("created_at", { ascending: false }).limit(10),
      ]);
      return { trips: trips.data ?? [], users: users.data ?? [] };
    },
  });

  const cards = [
    { label: "Usuarios", value: stats?.users ?? 0, icon: Users },
    { label: "Viajes", value: stats?.trips ?? 0, icon: Plane },
    { label: "Ciudades", value: stats?.cities ?? 0, icon: MapPin },
    { label: "Fotos", value: stats?.photos ?? 0, icon: ImageIcon },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-primary" />
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Administración</p>
          <h1 className="font-display text-4xl font-bold">Panel admin</h1>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {cards.map(c => (
          <div key={c.label} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <c.icon className="h-5 w-5 text-primary" />
            <p className="mt-3 font-display text-3xl font-bold">{c.value}</p>
            <p className="text-sm text-muted-foreground">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <h2 className="mb-4 font-display text-xl font-semibold">Últimos viajes</h2>
          <ul className="divide-y divide-border text-sm">
            {recent?.trips.map((t: any) => (
              <li key={t.id} className="flex justify-between py-2.5">
                <span className="font-medium">{t.name}</span>
                <span className="text-xs text-muted-foreground">{t.status} · {new Date(t.created_at).toLocaleDateString()}</span>
              </li>
            )) ?? <li className="py-2 text-muted-foreground">—</li>}
          </ul>
        </section>
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <h2 className="mb-4 font-display text-xl font-semibold">Últimos usuarios</h2>
          <ul className="divide-y divide-border text-sm">
            {recent?.users.map((u: any) => (
              <li key={u.id} className="flex justify-between py-2.5">
                <span className="font-medium">{u.display_name ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{u.country ?? ""} · {new Date(u.created_at).toLocaleDateString()}</span>
              </li>
            )) ?? <li className="py-2 text-muted-foreground">—</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}