import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasAiAccess } from "@/lib/ai-access";
import {
  Plane,
  MapPin,
  Camera,
  Globe2,
  Landmark,
  Map as MapIcon,
  Sparkles,
  Route as RouteIcon,
} from "lucide-react";
import { HeicImage } from "@/components/HeicImage";
import { useTripCovers } from "@/lib/covers";
import bgTrips from "@/assets/viajes.jpg";
import bgCities from "@/assets/ciudades.jpg";
import bgMap from "@/assets/paises.jpg";
import bgGallery from "@/assets/fotografias.jpg";
import bgRoutes from "@/assets/rutas.jpg";
import bgPlaces from "@/assets/lugares.jpg";
import { GettingStartedFlow } from "@/components/GettingStartedFlow";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [
    { title: "Panel · Travesías" },
    { name: "description", content: "Tu diario de viajes, ciudades, fotografías y últimos destinos en Travesías." },
    { property: "og:title", content: "Panel · Travesías" },
    { property: "og:description", content: "Tu diario de viajes, ciudades, fotografías y últimos destinos en Travesías." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { start?: boolean; allowEmpty?: boolean } => ({
    start: search.start === true || search.start === "true",
    allowEmpty: search.allowEmpty === true || search.allowEmpty === "true",
  }),
  component: Dashboard,
});

function Stat({ icon: Icon, label, value, to, bg }: any) {
  return (
    <Link
      to={to}
      className="group relative rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-warm overflow-hidden aspect-[16/9]"
    >
      {/* Imagen de fondo que cubre todo el cuadro, mantiene proporción (object-cover) */}
      <img
        src={bg}
        alt={label}
        className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
      />

      {/* overlay para contraste (opcional, mantenemos texto legible) */}
      <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-ink/30 to-transparent" />

      {/* Contenido por encima de la imagen */}
      <div className="relative z-10 flex h-full flex-col justify-between p-6">
        <div className="flex items-center justify-between">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-primary group-hover:bg-accent group-hover:text-accent-foreground transition-colors">
            <Icon className="h-5 w-5" />
          </div>
          <span className="text-3xl font-display font-bold">{value}</span>
        </div>
      </div>

      {/* Etiqueta posicionada por encima de la imagen (absoluta, z más alto) */}
      <p className="absolute left-6 bottom-6 z-20 text-sm font-medium text-cream/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
        {label}
      </p>
    </Link>
  );
}

function Dashboard() {
  const { start, allowEmpty } = Route.useSearch();
  const { data: stats } = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return { trips: 0, cities: 0, photos: 0, countries: 0, places: 0, rutas: "" };
      const [trips, cities, photos, instagram, places] = await Promise.all([
        supabase.from("trips").select("id, countries", { count: "exact" }).eq("user_id", user.id),
        supabase.from("cities").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("photos").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase
          .from("instagram_embeds")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),
        supabase
          .from("places")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("relevance", "imprescindible")
          .eq("rating", 5),
      ]);
      const countries = new Set<string>();
      (trips.data ?? []).forEach((t: any) =>
        (t.countries ?? []).forEach((c: string) => countries.add(c)),
      );
      const rutas = "";
      return {
        trips: trips.count ?? 0,
        cities: cities.count ?? 0,
        photos: (photos.count ?? 0) + (instagram.count ?? 0),
        countries: countries.size,
        places: places.count ?? 0,
        rutas,
      };
    },
  });
  const { data: isAdmin = false } = useQuery({
    queryKey: ["dashboard-is-admin"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return false;
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
      return Boolean(data);
    },
  });
  const { data: canUseAi = false } = useQuery({
    queryKey: ["can-use-ai"],
    queryFn: hasAiAccess,
  });

  const { data: recent } = useQuery({
    queryKey: ["recent-trips"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return [];
      const { data } = await supabase
        .from("trips")
        .select("id,name,countries,start_date,end_date,status,description,cover_url,relevance,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(6);
      return data ?? [];
    },
  });
  const { data: covers } = useTripCovers(recent);

  const isEmpty = Boolean(
    stats &&
    stats.trips === 0 &&
    stats.cities === 0 &&
    stats.photos === 0 &&
    stats.countries === 0 &&
    stats.places === 0,
  );
  if (start || (isEmpty && !allowEmpty)) return <GettingStartedFlow />;

  return (
    <div className="space-y-10">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Tu atlas</p>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="font-display text-4xl font-bold md:text-5xl">Buenos días, viajero</h1>
          <Link
            to="/dashboard"
            search={{ start: true }}
            aria-label="Abrir guía para comenzar"
            title="Abrir guía para comenzar"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary"
          >
            <RouteIcon className="h-5 w-5" />
          </Link>
        </div>
        <p className="mt-2 flex items-center gap-2 text-muted-foreground">
          Aquí está el resumen de tu diario de viajes.
          <Link
            to="/current-trip"
            aria-label="Ir a mi viaje en curso"
            title="Ir a mi viaje en curso"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary"
          >
            <Plane className="h-4 w-4" />
          </Link>
          {isAdmin && (
            <span className="ml-1 inline-flex items-center gap-1 md:hidden">
              <Link
                to="/map"
                search={{ trip: undefined, city: undefined } as any}
                aria-label="Abrir mapa"
                title="Abrir mapa"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary"
              >
                <MapIcon className="h-4 w-4" />
              </Link>
              {canUseAi && (
                <Link
                  to="/trip-generator"
                  aria-label="Abrir Nuevas rutas"
                  title="Abrir Nuevas rutas"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary"
                >
                  <Sparkles className="h-4 w-4" />
                </Link>
              )}
            </span>
          )}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Stat
          icon={Globe2}
          label="Países"
          value={stats?.countries ?? 0}
          to="/countries"
          bg={bgMap}
        />
        <Stat icon={Plane} label="Viajes" value={stats?.trips ?? 0} to="/trips" bg={bgTrips} />
        <Stat
          icon={MapPin}
          label="Ciudades"
          value={stats?.cities ?? 0}
          to="/cities"
          bg={bgCities}
        />
        <Stat
          icon={Landmark}
          label="Lugares imprescindibles"
          value={stats?.places ?? 0}
          to="/essential-places"
          bg={bgPlaces}
        />
        <Stat
          icon={Camera}
          label="Mis imagenes"
          value={stats?.photos ?? 0}
          to="/gallery"
          bg={bgGallery}
        />
        {canUseAi && (
          <Stat
            icon={MapPin}
            label="Nuevas rutas"
            value={stats?.rutas ?? ""}
            to="/trip-generator"
            bg={bgRoutes}
          />
        )}
      </div>

      <section>
        <div className="mb-4 flex items-end justify-between">
          <h2 className="font-display text-2xl font-semibold">Últimos viajes</h2>
          <Link to="/trips" className="text-sm font-medium text-primary hover:underline">
            Ver todos →
          </Link>
        </div>
        {recent && recent.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {recent.map((t: any) => (
              <Link
                key={t.id}
                to="/trips/$id"
                params={{ id: t.id }}
                className="group overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-1 hover:shadow-warm"
              >
                <div className="aspect-[16/10] overflow-hidden bg-secondary">
                  {covers?.[t.id] ? (
                    <HeicImage
                      storagePath={covers[t.id] ?? ""}
                      alt={t.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : t.cover_url ? (
                    <img
                      src={t.cover_url}
                      alt={t.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <Plane className="h-8 w-8" />
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {(t.countries ?? []).join(" · ") || "Sin país"}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-semibold">{t.name}</h3>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-12 text-center">
            <p className="text-muted-foreground">
              Aún no tienes viajes.{" "}
              <Link to="/trips" className="text-primary font-medium hover:underline">
                Crea el primero →
              </Link>
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

export default Dashboard;
