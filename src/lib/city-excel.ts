import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

type CityRow = {
  tipo: "ciudad" | "lugar" | "restaurante" | "hotel";
  ciudad: string;
  pais: string;
  descripcion: string;
  url_google: string;
  mejor_epoca: string;
  clima: string;
  moneda: string;
  nombre_item: string;
  categoria: string;
  direccion: string;
  url_google_maps: string;
  visitado: boolean | string;
  visibilidad: string;
  relevancia: number | string;
  calificacion_google: number | string;
  telefono: string;
  sitio_web: string;
};

export async function exportCitiesToExcel() {
  const { data: cities } = await supabase.from("cities").select("*").order("name");
  if (!cities?.length) throw new Error("No hay ciudades que exportar");
  const cityIds = cities.map((c: any) => c.id);
  const [{ data: places }, { data: rests }, { data: hotels }] = await Promise.all([
    supabase.from("places").select("city_id,name,category,address,google_maps_url,description,visited,visibility,relevance,google_rating,phone,website").in("city_id", cityIds),
    supabase.from("restaurants").select("city_id,name,cuisine,address,google_maps_url,description,visited,visibility,relevance,google_rating,phone,website").in("city_id", cityIds),
    supabase.from("hotels").select("city_id,name,address,google_maps_url,description,visited,visibility,relevance,google_rating,phone,website").in("city_id", cityIds),
  ]);
  const rows: CityRow[] = [];
  const empty = { nombre_item: "", categoria: "", direccion: "", url_google_maps: "", visitado: "", visibilidad: "", relevancia: "", calificacion_google: "", telefono: "", sitio_web: "" };
  for (const c of cities as any[]) {
    rows.push({
      tipo: "ciudad", ciudad: c.name ?? "", pais: c.country ?? "",
      descripcion: c.description ?? "", url_google: c.google_maps_url ?? "",
      mejor_epoca: c.best_season ?? "", clima: c.climate ?? "", moneda: c.currency ?? "",
      ...empty,
    });
    const base = { ciudad: c.name ?? "", pais: c.country ?? "", url_google: "", mejor_epoca: "", clima: "", moneda: "" };
    for (const p of (places ?? []).filter((x: any) => x.city_id === c.id) as any[]) {
      rows.push({ 
        tipo: "lugar", 
        ...base, 
        descripcion: p.description ?? "",
        nombre_item: p.name ?? "", 
        categoria: p.category ?? "", 
        direccion: p.address ?? "", 
        url_google_maps: p.google_maps_url ?? "",
        visitado: p.visited ?? false,
        visibilidad: p.visibility ?? "",
        relevancia: p.relevance ?? "",
        calificacion_google: p.google_rating ?? "",
        telefono: p.phone ?? "",
        sitio_web: p.website ?? "",
      });
    }
    for (const r of (rests ?? []).filter((x: any) => x.city_id === c.id) as any[]) {
      rows.push({ 
        tipo: "restaurante", 
        ...base, 
        descripcion: r.description ?? "",
        nombre_item: r.name ?? "", 
        categoria: r.cuisine ?? "", 
        direccion: r.address ?? "", 
        url_google_maps: r.google_maps_url ?? "",
        visitado: r.visited ?? false,
        visibilidad: r.visibility ?? "",
        relevancia: r.relevance ?? "",
        calificacion_google: r.google_rating ?? "",
        telefono: r.phone ?? "",
        sitio_web: r.website ?? "",
      });
    }
    for (const h of (hotels ?? []).filter((x: any) => x.city_id === c.id) as any[]) {
      rows.push({ 
        tipo: "hotel", 
        ...base, 
        descripcion: h.description ?? "",
        nombre_item: h.name ?? "", 
        categoria: "", 
        direccion: h.address ?? "", 
        url_google_maps: h.google_maps_url ?? "",
        visitado: h.visited ?? false,
        visibilidad: h.visibility ?? "",
        relevancia: h.relevance ?? "",
        calificacion_google: h.google_rating ?? "",
        telefono: h.phone ?? "",
        sitio_web: h.website ?? "",
      });
    }
  }
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Ciudades");
  XLSX.writeFile(wb, `ciudades-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function importCitiesFromExcel(file: File): Promise<{ cities: number; items: number }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Debes iniciar sesión");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  const cityIds = new Map<string, string>(); // name(lower) → id
  let created = 0, items = 0;
  for (const r of rows) {
    const tipo = String(r.tipo ?? "").trim().toLowerCase();
    const cityName = String(r.ciudad ?? r.city ?? "").trim();
    if (!cityName) continue;
    const key = cityName.toLowerCase();
    let cityId = cityIds.get(key);
    if (!cityId) {
      const { data: existing } = await supabase.from("cities").select("id").eq("user_id", user.id).ilike("name", cityName).maybeSingle();
      cityId = existing?.id;
    }
    if (tipo === "ciudad" || (!tipo && !cityId)) {
      if (!cityId) {
        const { data: c, error: cityError } = await supabase.from("cities").insert({
          user_id: user.id, name: cityName,
          country: String(r.pais ?? r["país"] ?? "").trim(),
          description: String(r.descripcion ?? r["descripción"] ?? "").trim() || null,
          google_maps_url: String(r.url_google ?? "").trim() || null,
          best_season: String(r.mejor_epoca ?? r["mejor época"] ?? "").trim() || null,
          climate: String(r.clima ?? "").trim() || null,
          currency: String(r.moneda ?? "").trim() || null,
          visibility: "private",
        }).select("id").single();
        if (cityError) {
          console.error(`Error creating city ${cityName}:`, cityError);
          continue;
        }
        cityId = c?.id;
        if (cityId) created++;
      }
      if (cityId) cityIds.set(key, cityId);
      continue;
    }
    if (!cityId) continue;
    cityIds.set(key, cityId);
    const name = String(r.nombre_item ?? r.nombre ?? "").trim();
    if (!name) continue;
    
    try {
      if (tipo === "lugar" || tipo === "place") {
        const { error } = await supabase.from("places").insert({ 
          user_id: user.id,
          city_id: cityId,
          name,
          category: (String(r.categoria ?? "other").trim() || "other") as any,
          address: String(r.direccion ?? r["dirección"] ?? "").trim() || null,
          google_maps_url: String(r.url_google_maps ?? r.url ?? "").trim() || null,
          description: String(r.descripcion ?? r["descripción"] ?? "").trim() || null,
          visited: r.visitado === true || r.visitado === "true" || r.visitado === 1 || r.visitado === "1",
          visibility: String(r.visibilidad ?? "private").trim() || "private",
          relevance: r.relevancia ? (isNaN(Number(r.relevancia)) ? null : Number(r.relevancia)) : null,
          google_rating: r.calificacion_google ? (isNaN(Number(r.calificacion_google)) ? null : Number(r.calificacion_google)) : null,
          phone: String(r.telefono ?? "").trim() || null,
          website: String(r.sitio_web ?? r.website ?? "").trim() || null,
        });
        if (error) {
          console.error(`Error importing place ${name}:`, error);
          continue;
        }
        items++;
      } else if (tipo === "restaurante" || tipo === "restaurant") {
        const { error } = await supabase.from("restaurants").insert({ 
          user_id: user.id,
          city_id: cityId,
          name,
          cuisine: String(r.categoria ?? "").trim() || null,
          address: String(r.direccion ?? r["dirección"] ?? "").trim() || null,
          google_maps_url: String(r.url_google_maps ?? r.url ?? "").trim() || null,
          description: String(r.descripcion ?? r["descripción"] ?? "").trim() || null,
          visited: r.visitado === true || r.visitado === "true" || r.visitado === 1 || r.visitado === "1",
          visibility: String(r.visibilidad ?? "private").trim() || "private",
          relevance: r.relevancia ? (isNaN(Number(r.relevancia)) ? null : Number(r.relevancia)) : null,
          google_rating: r.calificacion_google ? (isNaN(Number(r.calificacion_google)) ? null : Number(r.calificacion_google)) : null,
          phone: String(r.telefono ?? "").trim() || null,
          website: String(r.sitio_web ?? r.website ?? "").trim() || null,
        });
        if (error) {
          console.error(`Error importing restaurant ${name}:`, error);
          continue;
        }
        items++;
      } else if (tipo === "hotel") {
        const { error } = await supabase.from("hotels").insert({
          user_id: user.id,
          city_id: cityId,
          name,
          address: String(r.direccion ?? r["dirección"] ?? "").trim() || null,
          google_maps_url: String(r.url_google_maps ?? r.url ?? "").trim() || null,
          description: String(r.descripcion ?? r["descripción"] ?? "").trim() || null,
          visited: r.visitado === true || r.visitado === "true" || r.visitado === 1 || r.visitado === "1",
          visibility: String(r.visibilidad ?? "private").trim() || "private",
          relevance: r.relevancia ? (isNaN(Number(r.relevancia)) ? null : Number(r.relevancia)) : null,
          google_rating: r.calificacion_google ? (isNaN(Number(r.calificacion_google)) ? null : Number(r.calificacion_google)) : null,
          phone: String(r.telefono ?? "").trim() || null,
          website: String(r.sitio_web ?? r.website ?? "").trim() || null,
        });
        if (error) {
          console.error(`Error importing hotel ${name}:`, error);
          continue;
        }
        items++;
      }
    } catch (err) {
      console.error(`Unexpected error importing ${tipo} ${name}:`, err);
    }
  }
  return { cities: created, items };
}
