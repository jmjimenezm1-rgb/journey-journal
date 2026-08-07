import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

function toISODate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    // Excel serial dates are days since 1899-12-30
    const d = new Date(Date.UTC(1899, 11, 30));
    d.setUTCDate(d.getUTCDate() + Math.round(Number(value)));
    return d.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export type TripExportRow = {
  nombre_viaje: string;
  descripcion: string;
  fecha_inicio: string;
  fecha_fin: string;
  visibilidad: string;
  relevance?: string;
  //relevancia?: string;
  veces_visitado?: number;
  km_avion?: number;
  countries?: string;
  //paises?: string;
  ciudad: string;
  url_ciudad: string;
};

export async function exportTripsToExcel() {
  const { data: trips, error: tripsError } = await supabase
    .from("trips")
    .select(
      "id,name,description,start_date,end_date,visibility,relevance,veces_visitado,km_avion,countries,status"
    );

  if (tripsError) {
    console.error(tripsError);
    throw tripsError;
  }

  if (!trips?.length) throw new Error("No hay viajes que exportar");

  const tripIds = trips.map((t) => t.id);
  const { data: tc, error: tcError } = await supabase
    .from("trip_cities")
    .select("trip_id,position,cities:city_id(name,google_maps_url,website)")
    .in("trip_id", tripIds)
    .order("position", { ascending: true });

  if (tcError) {
    console.error(tcError);
    throw tcError;
  }

  const byTrip = new Map<string, Array<{ name: string; url: string }>>();
  for (const row of tc ?? []) {
    const c: any = (row as any).cities;
    if (!c) continue;
    const key = String((row as any).trip_id);
    const arr = byTrip.get(key) ?? [];
    arr.push({ name: c.name ?? "", url: c.google_maps_url ?? c.website ?? "" });
    byTrip.set(key, arr);
  }

  const rows: TripExportRow[] = [];
  for (const t of trips) {
    const cities = byTrip.get(String(t.id)) ?? [];
    const base = {
      nombre_viaje: t.name,
      descripcion: t.description ?? "",
      fecha_inicio: (t as any).start_date ?? "",
      fecha_fin: (t as any).end_date ?? "",
      visibilidad: (t as any).visibility === "public" ? "publico" : "privado",
      relevance: (t as any).relevance ?? "",
      //relevancia: (t as any).relevance ?? "",
      veces_visitado: (t as any).veces_visitado ?? 0,
      km_avion: (t as any).km_avion ?? 0,
      countries: (t as any).countries ?? "",
      //paises: (t as any).countries ?? "",
    };

    if (!cities.length) {
      rows.push({ ...base, ciudad: "", url_ciudad: "" });
    } else {
      for (const c of cities) {
        rows.push({ ...base, ciudad: c.name, url_ciudad: c.url });
      }
    }
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Viajes");
  XLSX.writeFile(wb, `viajes-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function importTripsFromExcel(
  file: File
): Promise<{ trips: number; cities: number; errors: string[] }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Debes iniciar sesión");
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  const sheet = wb.Sheets[wb.SheetNames[0]];

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  console.log("📊 Filas leídas del Excel:", rows.length);
  console.log("Primera fila (para debug):", rows[0]);

  const normalizeRelevance = (
    value: unknown
  ):
    | "imprescindible"
    | "muy_interesante"
    | "interesante"
    | "recomendable"
    | "otros" => {
    const v = String(value ?? "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    switch (v) {
      case "imprescindible":
        return "imprescindible";

      case "muy interesante":
      case "muy_interesante":
        return "muy_interesante";

      case "interesante":
        return "interesante";

      case "recomendable":
        return "recomendable";

      default:
        return "otros";
    }
  };

  const toNumber = (value: unknown): number => {
    const n = Number(value);
    return isNaN(n) ? 0 : n;
  };

  type TripGroup = {
    name: string;
    description: string;
    start_date: string | null;
    end_date: string | null;

    visibility: "private" | "public";

    relevance:
      | "imprescindible"
      | "muy_interesante"
      | "interesante"
      | "recomendable"
      | "otros";

    veces_visitado: number;
    km_avion: number;

    countries: string;

    cities: Array<{
      name: string;
      url: string;
    }>;
  };

  const groups = new Map<string, TripGroup>();
  const errors: string[] = [];

  for (const r of rows) {
    const tripName = String(
      r.nombre_viaje ??
        r["nombre viaje"] ??
        r.viaje ??
        ""
    ).trim();

    if (!tripName) {
      errors.push("Fila ignorada: sin nombre_viaje");
      continue;
    }

    const group = groups.get(tripName) ?? {
      name: tripName,

      description: String(
        r.descripcion ??
          r["descripción"] ??
          ""
      ).trim(),

      start_date: null,
      end_date: null,

      visibility: "private",

      relevance: "otros",

      veces_visitado: 0,

      km_avion: 0,

      countries: "",

      cities: [],
    };

    if (!group.description) {
      group.description = String(
        r.descripcion ??
          r["descripción"] ??
          ""
      ).trim();
    }

    const start = toISODate(
      r.fecha_inicio ??
        r["fecha inicio"] ??
        r.start_date ??
        r.inicio
    );

    const end = toISODate(
      r.fecha_fin ??
        r["fecha fin"] ??
        r.end_date ??
        r.fin
    );

    if (start) {
      group.start_date = start;
    }

    if (end) {
      group.end_date = end;
    }

    const visRaw = String(
      r.visibilidad ??
      r.visibility ??
      r.publico ??
      ""
    )
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    if (visRaw) {
      group.visibility = /^(public|publico|público|si|sí|true|1)$/.test(visRaw)
        ? "public"
        : "private";
    }

    group.relevance = normalizeRelevance(
      r.relevance ??
        r.relevancia ??
        group.relevance
    );

    group.veces_visitado = toNumber(
      r.veces_visitado ??
        r["veces visitado"] ??
        group.veces_visitado
    );

    group.km_avion = toNumber(
      r.km_avion ??
        r["km avion"] ??
        r["km avión"] ??
        group.km_avion
    );

    const countries = String(
      r.countries ??
        r.country ??
        r.paises ??
        r.países ??
        r.pais ??
        r.país ??
        ""
    ).trim();

    if (countries) {
      // Asegurar que es texto plano, no un array
      group.countries = String(countries).trim();
    }

    const cityName = String(
      r.ciudad ??
        r.city ??
        ""
    ).trim();

    if (cityName) {
      group.cities.push({
        name: cityName,
        url: String(
          r.url_ciudad ??
            r["url ciudad"] ??
            r.url ??
            ""
        ).trim(),
      });
    }

    groups.set(tripName, group);
  }

  console.log(`✅ Viajes agrupados: ${groups.size}`);
  for (const [name, group] of groups) {
    console.log(`  - "${name}": ${group.cities.length} ciudades, inicio: ${group.start_date}, fin: ${group.end_date}, países: ${group.countries}`);
  }

  let tripCount = 0;
  let cityCount = 0;

  for (const g of groups.values()) {
    // explicit insert-or-update flow so we don't overwrite status on existing trips
    const { data: existingTrip, error: existingTripError } = await supabase
      .from("trips")
      .select("id,status")
      .eq("user_id", user.id)
      .eq("name", g.name)
      .maybeSingle();

    if (existingTripError) {
      const err = `Error al buscar viaje "${g.name}": ${existingTripError.message}`;
      console.error(err);
      errors.push(err);
      continue;
    }

    let tripId: string | undefined;

    if (existingTrip) {
      console.log(`🔄 Actualizando viaje existente: "${g.name}"`);
      // update only selected fields; do not overwrite status
      const { data: updatedTrip, error: updateError } = await supabase
        .from("trips")
        .update({
          description: g.description || null,
          start_date: g.start_date,
          end_date: g.end_date,
          visibility: g.visibility,
          relevance: g.relevance,
          veces_visitado: g.veces_visitado,
          km_avion: g.km_avion,
          countries: g.countries || null,
        })
        .eq("id", existingTrip.id)
        .select("id")
        .single();

      if (updateError || !updatedTrip) {
        const err = `Error al actualizar viaje "${g.name}": ${updateError?.message}`;
        console.error(err);
        errors.push(err);
        continue;
      }

      tripId = updatedTrip.id;
    } else {
      console.log(`➕ Creando nuevo viaje: "${g.name}"`);
      console.log(`   Datos: ${JSON.stringify({
        name: g.name,
        description: g.description,
        start_date: g.start_date,
        end_date: g.end_date,
        visibility: g.visibility,
        relevance: g.relevance,
        veces_visitado: g.veces_visitado,
        km_avion: g.km_avion,
        countries: g.countries,
      })}`);
      
      // insert new trip with default status = "finished"
      const { data: createdTrip, error: createError } = await supabase
        .from("trips")
        .insert({
          user_id: user.id,
          name: g.name,
          description: g.description || null,
          start_date: g.start_date,
          end_date: g.end_date,
          status: "finished",
          visibility: g.visibility,
          relevance: g.relevance,
          veces_visitado: g.veces_visitado,
          km_avion: g.km_avion,
          countries: g.countries || null,
        })
        .select("id")
        .single();

      if (createError || !createdTrip) {
        const err = `Error al crear viaje "${g.name}": ${createError?.message}`;
        console.error(err);
        errors.push(err);
        continue;
      }

      tripId = createdTrip.id;
    }

    if (!tripId) continue;

    tripCount++;

    let position = 0;

    for (const c of g.cities) {
      let cityId: string | undefined;

      const { data: existingCity } =
        await supabase
          .from("cities")
          .select("id")
          .eq("user_id", user.id)
          .ilike("name", c.name)
          .maybeSingle();

      if (existingCity) {
        cityId = existingCity.id;
      } else {
        const { data: createdCity } =
          await supabase
            .from("cities")
            .insert({
              user_id: user.id,
              name: c.name,
              country: "",
              google_maps_url: c.url || null,
              visibility: "private",
            })
            .select("id")
            .single();

        cityId = createdCity?.id;
      }

      if (!cityId) {
        errors.push(`No se pudo crear/obtener ciudad: "${c.name}"`);
        continue;
      }

      const { data: relation } =
        await supabase
          .from("trip_cities")
          .select("id")
          .eq("trip_id", tripId)
          .eq("city_id", cityId)
          .maybeSingle();

      if (!relation) {
        await supabase
          .from("trip_cities")
          .insert({
            trip_id: tripId,
            city_id: cityId,
            position,
          });
      }

      position++;
      cityCount++;
    }
  }

  console.log(`✅ Importación completada: ${tripCount} viajes, ${cityCount} ciudades`);
  if (errors.length > 0) {
    console.warn(`⚠️ ${errors.length} errores durante la importación`, errors);
  }

  return {
    trips: tripCount,
    cities: cityCount,
    errors,
  };
}
