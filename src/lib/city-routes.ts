import { jsPDF } from "jspdf";
import { supabase } from "@/integrations/supabase/client";
import { placeCategoryLabel } from "@/lib/place-categories";
import { restaurantCategoryLabel } from "@/lib/restaurant-categories";

export type StopKind = "place" | "restaurant" | "hotel";

export interface RouteTarget {
  id: string;
  name: string;
  kind: StopKind;
  address?: string | null;
  description?: string | null;
  category?: string | null;
  lat?: number | null;
  lng?: number | null;
  google_place_id?: string | null;
  google_maps_url?: string | null;
  google_rating?: number | null;
  website?: string | null;
  phone?: string | null;
  horario?: string | null;
}

export interface RouteStop {
  id: string;
  day_id: string;
  position: number;
  duracion_min: number | null;
  coste_estimado: number | null;
  hora_prevista: string | null;
  comentario: string | null;
  target: RouteTarget | null;
}

export interface RouteDay {
  id: string;
  day_number: number;
  title: string | null;
  notes: string | null;
  stops: RouteStop[];
}

export interface CityRoute {
  id: string;
  city_id: string;
  user_id: string;
  trip_id: string | null;
  title: string;
  num_days: number;
  notes: string | null;
  generated_by_ai: boolean;
  visibility: "private" | "public";
  position: number;
  days: RouteDay[];
}

const KIND_LABEL: Record<StopKind, string> = {
  place: "Lugar",
  restaurant: "Restaurante",
  hotel: "Alojamiento",
};

export function kindLabel(k: StopKind) {
  return KIND_LABEL[k];
}

function toTarget(row: any): RouteTarget | null {
  if (row.places) {
    const p = row.places;
    return { ...p, kind: "place", category: p.category, horario: p.horario_visita ?? null };
  }
  if (row.restaurants) {
    const r = row.restaurants;
    return { ...r, kind: "restaurant", category: restaurantCategoryLabel(r.cuisine), horario: r.horario ?? null };
  }
  if (row.hotels) {
    const h = row.hotels;
    return {
      ...h,
      kind: "hotel",
      category: h.zona_recomendada ?? null,
      description: h.notes ?? null,
    };
  }
  return null;
}

export async function fetchCityRoutes(cityId: string, publicOnly = false): Promise<CityRoute[]> {
  let routeQuery = supabase
    .from("city_routes")
    .select("*")
    .eq("city_id", cityId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (publicOnly) routeQuery = routeQuery.eq("visibility", "public");
  const { data: routes, error } = await routeQuery;
  if (error) throw error;
  const list = (routes ?? []) as any[];
  if (!list.length) return [];

  const { data: days } = await supabase
    .from("city_route_days")
    .select("*")
    .in(
      "route_id",
      list.map((r) => r.id),
    )
    .order("day_number", { ascending: true });
  const dayList = (days ?? []) as any[];

  let stopList: any[] = [];
  if (dayList.length) {
    const { data: stops } = await supabase
      .from("city_route_stops")
      .select("*, places(*), restaurants(*), hotels(*)")
      .in(
        "day_id",
        dayList.map((d) => d.id),
      )
      .order("position", { ascending: true });
    stopList = (stops ?? []) as any[];
  }

  return list.map((r) => ({
    ...r,
    days: dayList
      .filter((d) => d.route_id === r.id)
      .map((d) => ({
        id: d.id,
        day_number: d.day_number,
        title: d.title,
        notes: d.notes,
        stops: stopList
          .filter((s) => s.day_id === d.id)
          .map((s) => ({
            id: s.id,
            day_id: s.day_id,
            position: s.position,
            duracion_min: s.duracion_min,
            coste_estimado: s.coste_estimado != null ? Number(s.coste_estimado) : null,
            hora_prevista: s.hora_prevista,
            comentario: s.comentario,
            target: toTarget(s),
          })),
      })),
  })) as CityRoute[];
}

function waypointFor(t: RouteTarget | null): string | null {
  if (!t) return null;
  if (t.lat != null && t.lng != null) return `${t.lat},${t.lng}`;
  if (t.address) return t.address;
  return t.name || null;
}

/** Google Maps multi-stop directions URL, in visiting order. */
export function buildDirectionsUrl(stops: RouteStop[]): string | null {
  const pts = stops.map((s) => waypointFor(s.target)).filter(Boolean) as string[];
  if (pts.length === 0) return null;
  if (pts.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pts[0]!)}`;
  }
  const origin = pts[0]!;
  const destination = pts[pts.length - 1]!;
  const waypoints = pts.slice(1, -1);
  const params = new URLSearchParams({ api: "1", origin, destination, travelmode: "walking" });
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function dayTotals(day: RouteDay) {
  const min = day.stops.reduce((a, s) => a + (s.duracion_min ?? 0), 0);
  const cost = day.stops.reduce((a, s) => a + (s.coste_estimado ?? 0), 0);
  return { min, cost };
}

export function formatMinutes(min: number) {
  if (!min) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}min` : ""}` : `${m} min`;
}

function slug(s: string) {
  return (s || "ruta")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function exportRoutePDF(route: CityRoute, cityName: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = margin;

  const write = (
    text: string,
    size = 10,
    bold = false,
    color: [number, number, number] = [20, 20, 20],
  ) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    for (const line of doc.splitTextToSize(text, width)) {
      if (y > bottom) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += size + 4;
    }
  };

  write(route.title, 18, true);
  write(`${cityName} · ${route.num_days} día(s)`, 11);
  if (route.notes) write(route.notes, 10);
  y += 8;

  for (const day of route.days) {
    const t = dayTotals(day);
    y += 6;
    write(`Día ${day.day_number}${day.title ? ` · ${day.title}` : ""}`, 14, true);
    write(
      `Tiempo total: ${formatMinutes(t.min)} · Coste estimado: ${t.cost ? t.cost.toFixed(2) : "0"}`,
      9,
    );
    if (day.notes) write(day.notes, 9);
    const url = buildDirectionsUrl(day.stops);
    if (url) write(`Ruta en Google Maps: ${url}`, 8, false, [40, 80, 160]);
    y += 4;
    day.stops.forEach((s, i) => {
      const t2 = s.target;
      write(
        `${i + 1}. ${t2?.name ?? "(elemento eliminado)"}${t2 ? ` — ${kindLabel(t2.kind)}` : ""}`,
        11,
        true,
      );
      const meta: string[] = [];
      if (s.hora_prevista) meta.push(`Hora: ${s.hora_prevista}`);
      if (s.duracion_min) meta.push(`Duración: ${formatMinutes(s.duracion_min)}`);
      if (s.coste_estimado) meta.push(`Coste: ${s.coste_estimado}`);
      if (t2?.category) meta.push(`Categoría: ${placeCategoryLabel(t2.category)}`);
      if (t2?.horario) meta.push(`Horario: ${t2.horario}`);
      if (meta.length) write(meta.join(" · "), 9);
      if (t2?.address) write(`Dirección: ${t2.address}`, 9);
      if (t2?.description) write(t2.description, 9);
      if (s.comentario) write(`Nota: ${s.comentario}`, 9);
      if (t2?.google_maps_url) write(t2.google_maps_url, 8, false, [40, 80, 160]);
      y += 6;
    });
  }

  doc.save(`${slug(cityName)}-${slug(route.title)}.pdf`);
}
