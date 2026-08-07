import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

function toISODate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const d = new Date(Date.UTC(1899, 11, 30) as unknown as number);
    d.setUTCDate(d.getUTCDate() + Math.round(value));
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
  ciudad: string;
  url_ciudad: string;
};

export async function exportTripsToExcel() {
  const { data: trips } = await supabase.from("trips").select("id,name,description,start_date,end_date,visibility");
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
    const base = {
      nombre_viaje: t.name,
      descripcion: t.description ?? "",
      fecha_inicio: (t as any).start_date ?? "",
      fecha_fin: (t as any).end_date ?? "",
      visibilidad: (t as any).visibility === "public" ? "publico" : "privado",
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
): Promise<{ trips: number; cities: number }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Debes iniciar sesión");
  }

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf);

  const sheet = wb.Sheets[wb.SheetNames[0]];

  const rows =
    XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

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

  for (const r of rows) {
    const tripName = String(
      r.nombre_viaje ??
        r["nombre viaje"] ??
        r.viaje ??
        ""
    ).trim();

    if (!tripName) continue;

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

    const vis = String(
      r.visibilidad ??
        r.visibility ??
        r.publico ??
        ""
    )
      .trim()
      .toLowerCase();

    if (vis) {
      group.visibility =
        /^(public|publico|público|si|sí|true|1)$/.test(vis)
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
      group.countries = countries;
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

  let tripCount = 0;
  let cityCount = 0;

  for (const g of groups.values()) {
    const { data: trip, error: tripError } =
      await supabase
        .from("trips")
        .upsert(
          {
            user_id: user.id,

            name: g.name,

            description: g.description || null,

            start_date: g.start_date,

            end_date: g.end_date,

            status: "planned",

            visibility: g.visibility,

            relevance: g.relevance,

            veces_visitado: g.veces_visitado,

            km_avion: g.km_avion,

            countries: g.countries || null,
          },
          {
            onConflict: "user_id,name",
          }
        )
        .select("id")
        .single();

    if (tripError || !trip) {
      console.error(tripError);
      continue;
    }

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
        continue;
      }

      const { data: relation } =
        await supabase
          .from("trip_cities")
          .select("id")
          .eq("trip_id", trip.id)
          .eq("city_id", cityId)
          .maybeSingle();

      if (!relation) {
        await supabase
          .from("trip_cities")
          .insert({
            trip_id: trip.id,
            city_id: cityId,
            position,
          });
      }

      position++;
      cityCount++;
    }
  }

  return {
    trips: tripCount,
    cities: cityCount,
  };
}
