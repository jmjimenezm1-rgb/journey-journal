import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { IconAction } from "@/components/IconAction";
import { Table2, Map as MapIcon, Globe2, MapPin, Plane } from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import { countryDaysMap, daysLived, pct, yearsRange, type ProfileLite } from "@/lib/profile-stats";

export const Route = createFileRoute("/_authenticated/countries/")({
  head: () => ({
    meta: [
      { title: "Países visitados · Atlas" },
      { name: "description", content: "Explora los países que has visitado en vista de tabla o en un mapa interactivo." },
      { property: "og:title", content: "Países visitados · Atlas" },
      { property: "og:description", content: "Tabla y mapa de los países de tus viajes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: CountriesPage,
});

type CountryRow = {
  country: string;
  trips: number;
  cities: number;
  years: string;
  km: number;
  days: number;
  lat: number | null;
  lng: number | null;
};

function CountriesPage() {
  const [view, setView] = useState<"table" | "map">("table");

  const { data: trips } = useQuery({
    queryKey: ["countries-trips"],
    //queryFn: async () => (await supabase.from("trips").select("id,name,countries,start_date,veces_visitado,km_avion")).data ?? [],
     queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      return (await supabase.from("trips").select("id,name,countries,start_date,veces_visitado,km_avion").eq("user_id", user.id)).data ?? [];
    },
  });
  const { data: cities } = useQuery({
    queryKey: ["countries-cities"],
    //queryFn: async () => (await supabase.from("cities").select("id,name,country,lat,lng,dias")).data ?? [],
     queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      return (await supabase.from("cities").select("id,name,country,lat,lng,dias").eq("user_id", user.id)).data ?? [];
    },
  });
  const { data: profile } = useQuery({
    queryKey: ["profile-basics"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      return (await supabase.from("profiles").select("birth_date,residence_city,residence_country").eq("id", user.id).maybeSingle()).data as ProfileLite | null;
    },
  });
  const lived = daysLived(profile ?? undefined);

  const rows = useMemo<CountryRow[]>(() => {
    const map = new Map<string, { trips: number; cities: number; years: Set<string>; km: number; pts: Array<{ lat: number; lng: number }> }>();
    const get = (c: string) => {
      const key = c.trim();
      if (!map.has(key)) map.set(key, { trips: 0, cities: 0, years: new Set(), km: 0, pts: [] });
      return map.get(key)!;
    };
    for (const t of (trips ?? []) as any[]) {
      for (const c of t.countries ?? []) {
        if (!c) continue;
        const e = get(c);
        e.trips += Number(t.veces_visitado ?? 0);
        e.km += Number(t.km_avion ?? 0);
        if (t.start_date) e.years.add(String(new Date(t.start_date).getFullYear()));
      }
    }
    for (const c of (cities ?? []) as any[]) {
      if (!c.country) continue;
      const e = get(c.country);
      e.cities += 1;
      if (c.lat != null && c.lng != null) e.pts.push({ lat: Number(c.lat), lng: Number(c.lng) });
    }
    const dayMap = countryDaysMap(((cities ?? []) as any[]).map((c) => ({ name: c.name, country: c.country, dias: c.dias })), profile ?? undefined);
    return [...map.entries()]
      .map(([country, e]) => ({
        country,
        trips: e.trips,
        cities: e.cities,
        years: yearsRange(e.years),
        km: e.km,
        days: dayMap.get(country) ?? 0,
        lat: e.pts.length ? e.pts.reduce((s, p) => s + p.lat, 0) / e.pts.length : null,
        lng: e.pts.length ? e.pts.reduce((s, p) => s + p.lng, 0) / e.pts.length : null,
      }))
      //.sort((a, b) => a.country.localeCompare(b.country));
        .sort((a, b) => b.trips - a.trips);
  }, [trips, cities, profile]);

  return (
    <div className="container mx-auto space-y-6 px-6 py-8">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Atlas</p>
          <h1 className="truncate font-display text-3xl font-bold">Países visitados</h1>
          <p className="text-sm text-muted-foreground">
            {rows.length} países · {rows.reduce((s, r) => s + r.cities, 0)} ciudades ·{" "}
            {rows.reduce((s, r) => s + r.trips, 0)} viajes ·{" "}
            {rows.reduce((s, r) => s + r.km, 0).toLocaleString()} km en avión
          </p>
        </div>
        <div className="inline-flex shrink-0 rounded-md border border-input p-0.5">
          <IconAction icon={Table2} label="Vista tabla" labelFrom="lg" variant="ghost" active={view === "table"} onClick={() => setView("table")} className={view === "table" ? "bg-secondary text-foreground" : ""} />
          <IconAction icon={MapIcon} label="Vista mapa" labelFrom="lg" variant="ghost" active={view === "map"} onClick={() => setView("map")} className={view === "map" ? "bg-secondary text-foreground" : ""} />
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Globe2 className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">Aún no hay países registrados en tus viajes.</p>
        </div>
      ) : view === "table" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">País</th>
                <th className="p-3">Ir a</th>
                <th className="p-3">Viajes</th>
                <th className="p-3">Ciudades</th>
                <th className="p-3">Años</th>
                <th className="p-3 text-right">Días</th>
                <th className="p-3 text-right">%</th>
                <th className="p-3 text-right"><span className="inline-flex items-center gap-1"><Plane className="h-3.5 w-3.5" /> Km</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.country} className="border-t border-border/60 hover:bg-secondary/40">
                  <td className="p-3 font-medium">
                    <Link to="/countries/$country" params={{ country: r.country }} search={{ countryTab: "trips" } as any} className="hover:text-primary">{r.country}</Link>
                  </td>
                  <td className="p-3">
                    <div className="inline-flex gap-2">
                      <Link to="/countries/$country" params={{ country: r.country }} search={{ countryTab: "trips" } as any} title="Viajes" aria-label="Viajes" className="rounded-md p-1.5 text-primary hover:bg-secondary">
                        <Plane className="h-4 w-4" />
                      </Link>
                      <Link to="/countries/$country" params={{ country: r.country }} search={{ countryTab: "cities" } as any} title="Ciudades" aria-label="Ciudades" className="rounded-md p-1.5 text-primary hover:bg-secondary">
                        <MapPin className="h-4 w-4" />
                      </Link>
                    </div>
                  </td>
                  <td className="p-3">{r.trips}</td>
                  <td className="p-3">{r.cities}</td>
                  <td className="p-3 text-muted-foreground">{r.years || "—"}</td>
                  <td className="p-3 text-right tabular-nums">{r.days ? r.days.toLocaleString() : "—"}</td>
                  <td className="p-3 text-right tabular-nums text-muted-foreground">{r.days ? pct(r.days, lived) : "—"}</td>
                  <td className="p-3 text-right tabular-nums">{r.km ? r.km.toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <CountriesMap rows={rows} />
      )}
    </div>
  );
}

function CountriesMap({ rows }: { rows: CountryRow[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasMapsKey) { setError("Falta la clave de Google Maps."); return; }
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const map = new g.maps.Map(ref.current, { zoom: 2, center: { lat: 20, lng: 0 }, mapTypeControl: false, streetViewControl: false });
        const bounds = new g.maps.LatLngBounds();
        rows.filter((r) => r.lat != null && r.lng != null).forEach((r) => {
          const pos = { lat: r.lat!, lng: r.lng! };
          const circle = new g.maps.Circle({
            map, center: pos,
            radius: 120000 + Math.min(r.cities, 12) * 40000,
            fillColor: "#c2410c", fillOpacity: 0.35, strokeColor: "#c2410c", strokeOpacity: 0.8, strokeWeight: 1,
            clickable: true,
          });
          const marker = new g.maps.Marker({ map, position: pos, title: `${r.country} · ${r.cities} ciudades` });
          const go = () => navigate({ to: "/countries/$country", params: { country: r.country }, search: { countryTab: "trips" } as any });
          circle.addListener("click", go);
          marker.addListener("click", go);
          bounds.extend(pos);
        });
        if (!bounds.isEmpty()) map.fitBounds(bounds);
      })
      .catch((e) => setError(e.message));
    return () => { cancelled = true; };
  }, [rows, navigate]);

  if (error) return <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{error}</div>;
  return <div ref={ref} className="h-[70vh] w-full overflow-hidden rounded-2xl border border-border" />;
}
