import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

export type TripExportRow = {
  nombre_viaje: string;
  descripcion: string;
  ciudad: string;
  url_ciudad: string;
};

export async function exportTripsToExcel() {
  const { data: trips } = await supabase.from("trips").select("id,name,description");
  if (!trips?.length) throw new Error("No hay viajes que exportar");
  const tripIds = trips.map((t) => t.id);
  const { data: tc } = await supabase
    .from("trip_cities")
    .select("trip_id,position,cities:city_id(name,google_maps_url,website)")
    .in("trip_id", tripIds)
    .order("position", { ascending: true });
  const byTrip = new Map<string, Array<{ name: string; url: string }>>();
  for (const row of tc ?? []) {
    const c: any = (row as any).cities;
    if (!c) continue;
    const arr = byTrip.get((row as any).trip_id) ?? [];
    arr.push({ name: c.name ?? "", url: c.google_maps_url ?? c.website ?? "" });
    byTrip.set((row as any).trip_id, arr);
  }
  const rows: TripExportRow[] = [];
  for (const t of trips) {
    const cities = byTrip.get(t.id) ?? [];
    if (!cities.length) {
      rows.push({ nombre_viaje: t.name, descripcion: t.description ?? "", ciudad: "", url_ciudad: "" });
    } else {
      for (const c of cities) {
        rows.push({ nombre_viaje: t.name, descripcion: t.description ?? "", ciudad: c.name, url_ciudad: c.url });
      }
    }
  }
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Viajes");
  XLSX.writeFile(wb, `viajes-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function importTripsFromExcel(file: File): Promise<{ trips: number; cities: number }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Debes iniciar sesión");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  type G = { name: string; description: string; cities: Array<{ name: string; url: string }> };
  const groups = new Map<string, G>();
  for (const r of rows) {
    const name = String(r.nombre_viaje ?? r["nombre viaje"] ?? r.viaje ?? "").trim();
    if (!name) continue;
    const g = groups.get(name) ?? { name, description: String(r.descripcion ?? r["descripción"] ?? "").trim(), cities: [] };
    if (!g.description && r.descripcion) g.description = String(r.descripcion).trim();
    const cityName = String(r.ciudad ?? r.city ?? "").trim();
    if (cityName) g.cities.push({ name: cityName, url: String(r.url_ciudad ?? r["url ciudad"] ?? r.url ?? "").trim() });
    groups.set(name, g);
  }

  let tripCount = 0, cityCount = 0;
  for (const g of groups.values()) {
    const { data: trip, error: te } = await supabase
      .from("trips")
      .insert({ user_id: user.id, name: g.name, description: g.description || null, status: "planned", visibility: "private" })
      .select("id")
      .single();
    if (te || !trip) continue;
    tripCount++;
    let position = 0;
    for (const c of g.cities) {
      let { data: existing } = await supabase.from("cities").select("id").eq("user_id", user.id).ilike("name", c.name).maybeSingle();
      let cityId = existing?.id;
      if (!cityId) {
        const { data: created } = await supabase
          .from("cities")
          .insert({ user_id: user.id, name: c.name, country: "", google_maps_url: c.url || null, visibility: "private" })
          .select("id")
          .single();
        cityId = created?.id;
      }
      if (cityId) {
        await supabase.from("trip_cities").insert({ trip_id: trip.id, city_id: cityId, position });
        position++;
        cityCount++;
      }
    }
  }
  return { trips: tripCount, cities: cityCount };
}