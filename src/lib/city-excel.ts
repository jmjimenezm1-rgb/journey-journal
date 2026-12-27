import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { placeCategoryLabel, toPlaceCategory } from "@/lib/place-categories"; 

type CityRow = {
  tipo: "ciudad" | "lugar" | "restaurante" | "hotel";
  ciudad: string;
  pais: string;
  descripcion: string;
  url_google: string;
  mejor_epoca: string;
  clima: string;
  moneda: string;
  dias: number | string;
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
  lat: number | string;
  lng: number | string;
};

const EXPORT_PAGE_SIZE = 1000;

/**
 * Supabase/Lovable puede limitar cada respuesta a 1.000 filas aunque se
 * solicite un rango mayor. Recorremos todas las páginas hasta completar la
 * extracción.
 */
async function fetchAllRows<T>(
  createQuery: (from: number, to: number) => any
): Promise<T[]> {
  const result: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await createQuery(
      from,
      from + EXPORT_PAGE_SIZE - 1
    );

    if (error) throw error;

    const page = (data ?? []) as T[];
    result.push(...page);

    if (page.length < EXPORT_PAGE_SIZE) break;
    from += EXPORT_PAGE_SIZE;
  }

  return result;
}

export async function exportCitiesToExcel() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) throw new Error("Debes iniciar sesión para exportar tus ciudades");

  const cities = await fetchAllRows<any>((from, to) =>
    supabase
      .from("cities")
      .select("*")
      .eq("user_id", user.id)
      .order("name")
      .range(from, to)
  );

  if (!cities.length) throw new Error("No hay ciudades que exportar");

  // Se filtra por usuario en la consulta y por city_id al construir las
  // filas. Así evitamos el límite de longitud de una consulta .in(...) con
  // cientos de UUID y no se mezclan registros de otros usuarios.
  const [places, rests, hotels] = await Promise.all([
    fetchAllRows<any>((from, to) =>
      supabase
        .from("places")
        .select(
          "city_id,name,category,address,google_maps_url,description,visited,visibility,relevance,google_rating,phone,website,lat,lng"
        )
        .eq("user_id", user.id)
        .range(from, to)
    ),
    fetchAllRows<any>((from, to) =>
      supabase
        .from("restaurants")
        .select(
          "city_id,name,cuisine,address,google_maps_url,description,notes,visited,visibility,relevance,google_rating,phone,website,lat,lng"
        )
        .eq("user_id", user.id)
        .range(from, to)
    ),
    fetchAllRows<any>((from, to) =>
      supabase
        .from("hotels")
        .select(
          "city_id,name,address,google_maps_url,notes,visited,visibility,relevance,google_rating,phone,website,lat,lng"
        )
        .eq("user_id", user.id)
        .range(from, to)
    ),
  ]);

  const rows: CityRow[] = [];

  const empty = {
    categoria: "",
    visitado: "",
    calificacion_google: "",
    telefono: "",
    sitio_web: "",
  };

  for (const c of cities) {
    rows.push({
      tipo: "ciudad",
      ciudad: c.name ?? "",
      pais: c.country ?? "",
      descripcion: c.description ?? "",
      url_google: c.google_maps_url ?? "",
      mejor_epoca: c.best_season ?? "",
      clima: c.climate ?? "",
      moneda: c.currency ?? "",
      dias: c.dias ?? "",
      nombre_item: c.name ?? "",
      direccion: c.address ?? "",
      url_google_maps: c.google_maps_url ?? "",
      visibilidad: c.visibility ?? "",
      relevancia: c.relevance ?? "",
      lat: c.lat ?? "",
      lng: c.lng ?? "",
      ...empty,
    });

    const base = {
      ciudad: c.name ?? "",
      pais: c.country ?? "",
      url_google: "",
      mejor_epoca: "",
      clima: "",
      moneda: "",
      dias: "",
    };

    for (const p of places.filter(
      (x: any) => String(x.city_id) === String(c.id)
    )) {
      rows.push({
        tipo: "lugar",
        ...base,
        descripcion: p.description ?? "",
        nombre_item: p.name ?? "",
        categoria: placeCategoryLabel(p.category),
        direccion: p.address ?? "",
        url_google_maps: p.google_maps_url ?? "",
        visitado: p.visited ?? false,
        visibilidad: p.visibility ?? "",
        relevancia: p.relevance ?? "",
        calificacion_google: p.google_rating ?? "",
        telefono: p.phone ?? "",
        sitio_web: p.website ?? "",
        lat: p.lat ?? "",
        lng: p.lng ?? "",
      });
    }

    for (const r of rests.filter(
      (x: any) => String(x.city_id) === String(c.id)
    )) {
      rows.push({
        tipo: "restaurante",
        ...base,
        descripcion: r.description ?? r.notes ?? "",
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
        lat: r.lat ?? "",
        lng: r.lng ?? "",
      });
    }

    for (const h of hotels.filter(
      (x: any) => String(x.city_id) === String(c.id)
    )) {
      rows.push({
        tipo: "hotel",
        ...base,
        descripcion: h.notes ?? "",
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
        lat: h.lat ?? "",
        lng: h.lng ?? "",
      });
    }
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, "Ciudades");
  XLSX.writeFile(
    wb,
    `ciudades-${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export async function importCitiesFromExcel(
  file: File
): Promise<{ cities: number; items: number }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Debes iniciar sesión");

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  console.log("=== IMPORT STARTED ===");
  console.log("Total rows to process:", rows.length);

  const cityIds = new Map<string, string>(); // name(lower) -> id

  let created = 0;
  let items = 0;

  const normalizeText = (value: unknown): string => {
    return String(value ?? "").trim();
  };

  const normalizeNullableText = (value: unknown): string | null => {
    const text = String(value ?? "").trim();
    return text || null;
  };

  const normalizeNumber = (value: unknown): number | null => {
    const text = String(value ?? "")
      .trim()
      .replace(",", ".");

    if (text === "") return null;

    const number = Number(text);
    return isNaN(number) ? null : number;
  };

  const normalizeBoolean = (value: unknown): boolean => {
    const text = String(value ?? "").trim().toLowerCase();

    return (
      value === true ||
      value === 1 ||
      text === "true" ||
      text === "1" ||
      text === "sí" ||
      text === "si" ||
      text === "yes" ||
      text === "y" ||
      text === "verdadero"
    );
  };

  const normalizeVisibility = (value: unknown): "private" | "public" => {
    const text = String(value ?? "private").trim().toLowerCase();

    if (
      text === "public" ||
      text === "público" ||
      text === "publico" ||
      text === "visible"
    ) {
      return "public";
    }

    return "private";
  };

  const normalizeRelevance = (
    value: unknown
  ):
    | "imprescindible"
    | "muy_interesante"
    | "interesante"
    | "recomendable"
    | "otros" => {
    const text = String(value ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_");

    const relevanceMap: Record<
      string,
      | "imprescindible"
      | "muy_interesante"
      | "interesante"
      | "recomendable"
      | "otros"
    > = {
      imprescindible: "imprescindible",
      muy_interesante: "muy_interesante",
      muyinteresante: "muy_interesante",
      interesante: "interesante",
      recomendable: "recomendable",
      otros: "otros",
      otro: "otros",
      other: "otros",
    };

    return relevanceMap[text] || "otros";
  };

  const normalizeGoogleRating = (value: unknown): number => {
    const text = String(value ?? "")
      .trim()
      .replace(",", ".");

    if (text === "") return 0;

    const number = Number(text);
    return isNaN(number) ? 0 : number;
  };

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const r = rows[rowIndex];

    const tipo = normalizeText(r.tipo).toLowerCase();
    const cityName = normalizeText(r.ciudad ?? r.city);

    console.log(`\n--- Row ${rowIndex} ---`);
    console.log("tipo:", tipo, "cityName:", cityName);

    if (!cityName) {
      console.log("Skipping: no city name");
      continue;
    }

    const key = cityName.toLowerCase();
    let cityId = cityIds.get(key);

    if (!cityId) {
      const { data: existingCity, error: existingCityError } = await supabase
        .from("cities")
        .select("id")
        .eq("user_id", user.id)
        .ilike("name", cityName)
        .maybeSingle();

      if (existingCityError) {
        console.error(`Error looking up city ${cityName}:`, existingCityError);
      }

      cityId = existingCity?.id;
      console.log("Looked up cityId for", cityName, ":", cityId);
    } else {
      console.log("Found cityId in cache for", cityName, ":", cityId);
    }

    const rowVisibility = normalizeVisibility(r.visibilidad ?? r.visibility);
    const rowRelevance = normalizeRelevance(r.relevancia ?? r.relevance);

    const rowLat = normalizeNumber(
      r.lat ?? r.lay ?? r.latitude ?? r.latitud
    );

    const rowLng = normalizeNumber(
      r.lng ?? r.lon ?? r.long ?? r.longitude ?? r.longitud
    );

    if (tipo === "ciudad" || (!tipo && !cityId)) {
      console.log("Processing city row");

      const cityData = {
        country: normalizeNullableText(r.pais ?? r["país"]) ?? "",
        description: normalizeNullableText(r.descripcion ?? r["descripción"]),
        google_maps_url: normalizeNullableText(
          r.url_google ?? r.url_google_maps ?? r.url
        ),
        best_season: normalizeNullableText(
          r.mejor_epoca ?? r["mejor época"]
        ),
        climate: normalizeNullableText(r.clima),
        currency: normalizeNullableText(r.moneda),
        dias: normalizeNumber(r.dias),
        visibility: rowVisibility,
        relevance: rowRelevance,
        lat: rowLat,
        lng: rowLng,
      };

      if (!cityId) {
        const { data: createdCity, error: cityError } = await supabase
          .from("cities")
          .insert({
            user_id: user.id,
            name: cityName,
            ...cityData,
          })
          .select("id")
          .single();

        if (cityError) {
          console.error(`Error creating city ${cityName}:`, cityError);
          continue;
        }

        cityId = createdCity?.id;

        if (cityId) {
          created++;
          cityIds.set(key, cityId);
          console.log("City created with id:", cityId);
        }
      } else {
        const { error: updateCityError } = await supabase
          .from("cities")
          .update(cityData)
          .eq("id", cityId)
          .eq("user_id", user.id);

        if (updateCityError) {
          console.error(`Error updating city ${cityName}:`, updateCityError);
          continue;
        }

        cityIds.set(key, cityId);
        console.log("City updated successfully:", cityName);
      }

      continue;
    }

    if (!cityId) {
      console.log("Skipping: no cityId found or resolved");
      continue;
    }

    cityIds.set(key, cityId);

    const name = normalizeText(r.nombre_item ?? r.nombre);

    console.log("Item name:", name);

    if (!name) {
      console.log("Skipping: no item name");
      continue;
    }

    const description = normalizeNullableText(
      r.descripcion ?? r["descripción"]
    );

    const visited = normalizeBoolean(r.visitado ?? r.visited);
    const visibility = rowVisibility;
    const relevance = rowRelevance;
    const googleRating = normalizeGoogleRating(r.calificacion_google);
    const phone = normalizeNullableText(r.telefono);
    const website = normalizeNullableText(r.sitio_web ?? r.website);
    const address = normalizeNullableText(r.direccion ?? r["dirección"]);
    const googleMapsUrl = normalizeNullableText(
      r.url_google_maps ?? r.url_google ?? r.url
    );

    const lat = rowLat;
    const lng = rowLng;

    try {
      if (tipo === "lugar" || tipo === "place") {
        const category = toPlaceCategory(normalizeText(r.categoria));

        const placeData = {
          user_id: user.id,
          city_id: cityId,
          name,
          category: category as any,
          address,
          google_maps_url: googleMapsUrl,
          description,
          visited,
          visibility,
          relevance,
          google_rating: googleRating,
          phone,
          website,
          lat,
          lng,
        };

        console.log("Processing place with data:", placeData);

        const { data: existingPlace, error: existingPlaceError } =
          await supabase
            .from("places")
            .select("id")
            .eq("user_id", user.id)
            .eq("city_id", cityId)
            .ilike("name", name)
            .maybeSingle();

        if (existingPlaceError) {
          console.error(`Error looking up place ${name}:`, existingPlaceError);
          continue;
        }

        if (existingPlace?.id) {
          const { data: updatedPlace, error: updatePlaceError } =
            await supabase
              .from("places")
              .update({
                category: category as any,
                address,
                google_maps_url: googleMapsUrl,
                description,
                visited,
                visibility,
                relevance,
                google_rating: googleRating,
                phone,
                website,
                lat,
                lng,
              })
              .eq("id", existingPlace.id)
              .eq("user_id", user.id)
              .select("id")
              .single();

          if (updatePlaceError) {
            console.error(`Error updating place ${name}:`, updatePlaceError);
            continue;
          }

          console.log("Place updated successfully:", updatedPlace);
        } else {
          const { data: insertedPlace, error: insertPlaceError } =
            await supabase
              .from("places")
              .insert(placeData)
              .select("id")
              .single();

          if (insertPlaceError) {
            console.error(`Error importing place ${name}:`, insertPlaceError);
            continue;
          }

          console.log("Place inserted successfully:", insertedPlace);
        }

        items++;
      } else if (tipo === "restaurante" || tipo === "restaurant") {
        const cuisine = normalizeNullableText(r.categoria);

        const restaurantData = {
          user_id: user.id,
          city_id: cityId,
          name,
          cuisine,
          address,
          google_maps_url: googleMapsUrl,
          description,
          notes: description,
          visited,
          visibility,
          relevance,
          google_rating: googleRating,
          phone,
          website,
          lat,
          lng,
        };

        console.log("Processing restaurant with data:", restaurantData);

        const {
          data: existingRestaurant,
          error: existingRestaurantError,
        } = await supabase
          .from("restaurants")
          .select("id")
          .eq("user_id", user.id)
          .eq("city_id", cityId)
          .ilike("name", name)
          .maybeSingle();

        if (existingRestaurantError) {
          console.error(
            `Error looking up restaurant ${name}:`,
            existingRestaurantError
          );
          continue;
        }

        if (existingRestaurant?.id) {
          const {
            data: updatedRestaurant,
            error: updateRestaurantError,
          } = await supabase
            .from("restaurants")
            .update({
              cuisine,
              address,
              google_maps_url: googleMapsUrl,
              description,
              notes: description,
              visited,
              visibility,
              relevance,
              google_rating: googleRating,
              phone,
              website,
              lat,
              lng,
            })
            .eq("id", existingRestaurant.id)
            .eq("user_id", user.id)
            .select("id")
            .single();

          if (updateRestaurantError) {
            console.error(
              `Error updating restaurant ${name}:`,
              updateRestaurantError
            );
            continue;
          }

          console.log(
            "Restaurant updated successfully:",
            updatedRestaurant
          );
        } else {
          const {
            data: insertedRestaurant,
            error: insertRestaurantError,
          } = await supabase
            .from("restaurants")
            .insert(restaurantData)
            .select("id")
            .single();

          if (insertRestaurantError) {
            console.error(
              `Error importing restaurant ${name}:`,
              insertRestaurantError
            );
            continue;
          }

          console.log(
            "Restaurant inserted successfully:",
            insertedRestaurant
          );
        }

        items++;
      } else if (tipo === "hotel") {
        const hotelData = {
          user_id: user.id,
          city_id: cityId,
          name,
          address,
          google_maps_url: googleMapsUrl,
          notes: description,
          visibility,
          relevance,
          google_rating: googleRating,
          phone,
          website,
          lat,
          lng,
        };

        console.log("Processing hotel with data:", hotelData);

        const { data: existingHotel, error: existingHotelError } =
          await supabase
            .from("hotels")
            .select("id")
            .eq("user_id", user.id)
            .eq("city_id", cityId)
            .ilike("name", name)
            .maybeSingle();

        if (existingHotelError) {
          console.error(`Error looking up hotel ${name}:`, existingHotelError);
          continue;
        }

        if (existingHotel?.id) {
          const { data: updatedHotel, error: updateHotelError } =
            await supabase
              .from("hotels")
              .update({
                address,
                google_maps_url: googleMapsUrl,
                notes: description,
                visibility,
                relevance,
                google_rating: googleRating,
                phone,
                website,
                lat,
                lng,
              })
              .eq("id", existingHotel.id)
              .eq("user_id", user.id)
              .select("id")
              .single();

          if (updateHotelError) {
            console.error(`Error updating hotel ${name}:`, updateHotelError);
            continue;
          }

          console.log("Hotel updated successfully:", updatedHotel);
        } else {
          const { data: insertedHotel, error: insertHotelError } =
            await supabase
              .from("hotels")
              .insert(hotelData)
              .select("id")
              .single();

          if (insertHotelError) {
            console.error(`Error importing hotel ${name}:`, insertHotelError);
            continue;
          }

          console.log("Hotel inserted successfully:", insertedHotel);
        }

        items++;
      } else {
        console.log("Skipping: unknown tipo", tipo);
      }
    } catch (err) {
      console.error(`Unexpected error importing ${tipo} ${name}:`, err);
    }
  }

  console.log("=== IMPORT COMPLETED ===");
  console.log("Cities created:", created, "Items imported or updated:", items);

  return { cities: created, items };
}
