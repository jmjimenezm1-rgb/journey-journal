import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_PLACE_CATEGORY,
  normalizePlaceCategory,
  placeCategoryLabel,
  toPlaceCategory,
  type PlaceCategory,
} from "@/lib/place-categories";
import {
  DEFAULT_RESTAURANT_CATEGORY,
  normalizeRestaurantCategory,
  restaurantCategoryLabel,
  type RestaurantCategory,
} from "@/lib/restaurant-categories"; 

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


/**
 * Cabeceras del Excel normalizadas: sin acentos, en minúsculas y con
 * guiones bajos. Así «Categoría», «Categoria», «CATEGORÍA» o «category»
 * se leen igual que la cabecera exportada «categoria». Antes solo se
 * reconocía la forma exacta exportada y cualquier variante se leía
 * como celda vacía.
 */
export function normalizeExcelHeader(header: unknown): string {
  return String(header ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const IMPORT_HEADER_ALIASES: Record<string, string> = {
  category: "categoria",
  cuisine: "categoria",
  cocina: "categoria",
  tipo_cocina: "categoria",
  tipo_categoria: "categoria",
  categoria_del_lugar: "categoria",
  categoria_lugar: "categoria",
  categoria_de_lugar: "categoria",
  clasificacion: "categoria",
  clase: "categoria",
  type: "tipo",
  city: "ciudad",
  country: "pais",
  description: "descripcion",
  name: "nombre_item",
  nombre: "nombre_item",
  item: "nombre_item",
  address: "direccion",
  visited: "visitado",
  visibility: "visibilidad",
  relevance: "relevancia",
  google_rating: "calificacion_google",
  calificacion: "calificacion_google",
  phone: "telefono",
  website: "sitio_web",
  web: "sitio_web",
  latitude: "lat",
  latitud: "lat",
  longitude: "lng",
  longitud: "lng",
  lon: "lng",
  long: "lng",
  best_season: "mejor_epoca",
  climate: "clima",
  currency: "moneda",
  days: "dias",
};

/** Fila del Excel con las cabeceras normalizadas y alias resueltos. */
export function normalizeImportRow(
  row: Record<string, unknown>,
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [header, value] of Object.entries(row)) {
    const key = normalizeExcelHeader(header);
    if (!key) continue;
    const canonical =
      IMPORT_HEADER_ALIASES[key] ??
      (key.includes("categoria") || key.includes("category")
        ? "categoria"
        : key);
    if (
      normalized[canonical] === undefined ||
      String(normalized[canonical] ?? "").trim() === ""
    ) {
      normalized[canonical] = value;
    }
  }
  return normalized;
}

/**
 * Categoría de un lugar según la celda del Excel: normaliza los valores
 * nuevos en español y los antiguos en inglés. Si la celda viene vacía o
 * la columna no existe, devuelve null para no pisar la categoría que el
 * lugar ya tuviera (antes caía en «Otro»).
 */
export function resolveImportedPlaceCategory(
  value: unknown,
): PlaceCategory | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return normalizePlaceCategory(text) ?? toPlaceCategory(text);
}

/**
 * Categoría de un restaurante según la celda del Excel (categoria,
 * categoría, cuisine o cocina): normaliza a las 22 categorías
 * cerradas. Si la celda viene vacía devuelve null para no pisar la
 * categoría que el restaurante ya tuviera; en altas nuevas se usa
 * «Otro» por defecto.
 */
export function resolveImportedRestaurantCategory(
  value: unknown,
): RestaurantCategory | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  return normalizeRestaurantCategory(text);
}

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
        categoria: restaurantCategoryLabel(r.cuisine),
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
): Promise<{
  cities: number;
  items: number;
  categoriesUpdated: number;
  categoriesMissing: number;
  failures: number;
  failureMessages: string[];
}> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Debes iniciar sesión");

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils
    .sheet_to_json<Record<string, unknown>>(sheet)
    .map(normalizeImportRow);

  console.log("=== IMPORT STARTED ===");
  console.log("Total rows to process:", rows.length);

  const cityIds = new Map<string, string>(); // name(lower) -> id

  let created = 0;
  let items = 0;
  // Lugares cuya categoría quedó guardada tal como venía en el fichero,
  // verificado contra lo que devuelve la BD tras actualizar/crear.
  let categoriesUpdated = 0;
  let categoriesMissing = 0;
  // Los errores por fila antes solo iban a la consola y la carga parecía
  // correcta aunque no se hubiera actualizado nada (p. ej. si la BD aún
  // rechazaba las categorías en español). Ahora se cuentan y se devuelven.
  const failureMessages: string[] = [];
  const recordFailure = (message: string) => {
    failureMessages.push(message);
    console.error(message);
  };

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
          recordFailure(`Error creando la ciudad ${cityName}: ${cityError.message}`);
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
          recordFailure(`Error actualizando la ciudad ${cityName}: ${updateCityError.message}`);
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
        const category = resolveImportedPlaceCategory(r.categoria);
        if (!category) categoriesMissing++;

        const placeData = {
          user_id: user.id,
          city_id: cityId,
          name,
          category: (category ?? DEFAULT_PLACE_CATEGORY) as any,
          categoria: category ?? DEFAULT_PLACE_CATEGORY,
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
            .select("id,category,categoria")
            .eq("user_id", user.id)
            .eq("city_id", cityId)
            .ilike("name", name)
            .maybeSingle();

        if (existingPlaceError) {
          recordFailure(
            `Error buscando el lugar ${name}: ${existingPlaceError.message}`,
          );
          continue;
        }

        if (existingPlace?.id) {
          const { data: updatedPlace, error: updatePlaceError } =
            await supabase
              .from("places")
              .update({
                // Solo se toca la categoría si el fichero trae valor;
                // se sincroniza la columna libre `categoria`, que es la
                // que miran primero las colecciones de la portada.
                ...(category
                  ? { category: category as any, categoria: category }
                  : {}),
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
              .select("id,category")
              .single();

          if (updatePlaceError) {
            recordFailure(
              `Error actualizando el lugar ${name}: ${updatePlaceError.message}`,
            );
            continue;
          }

          if (category && updatedPlace?.category !== category) {
            recordFailure(
              `La categoría de ${name} no quedó guardada como «${category}» (quedó «${updatedPlace?.category ?? "sin valor"}»). Revisa que el script de categorías esté lanzado.`,
            );
          } else if (category) {
            categoriesUpdated++;
          }
          console.log("Place updated successfully:", updatedPlace);
        } else {
          const { data: insertedPlace, error: insertPlaceError } =
            await supabase
              .from("places")
              .insert(placeData)
              .select("id,category")
              .single();

          if (insertPlaceError) {
            recordFailure(
              `Error importando el lugar ${name}: ${insertPlaceError.message}`,
            );
            continue;
          }

          if (category && insertedPlace?.category === category) {
            categoriesUpdated++;
          }
          console.log("Place inserted successfully:", insertedPlace);
        }

        items++;
      } else if (tipo === "restaurante" || tipo === "restaurant") {
        const cuisine = resolveImportedRestaurantCategory(r.categoria);
        if (!cuisine) categoriesMissing++;

        const restaurantData = {
          user_id: user.id,
          city_id: cityId,
          name,
          cuisine: cuisine ?? DEFAULT_RESTAURANT_CATEGORY,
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
          recordFailure(
            `Error buscando el restaurante ${name}: ${existingRestaurantError.message}`,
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
              // Solo se toca la categoría si el fichero trae valor.
              ...(cuisine ? { cuisine } : {}),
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
            .select("id,cuisine")
            .single();

          if (updateRestaurantError) {
            recordFailure(
              `Error actualizando el restaurante ${name}: ${updateRestaurantError.message}`,
            );
            continue;
          }

          if (cuisine && updatedRestaurant?.cuisine !== cuisine) {
            recordFailure(
              `La categoría de ${name} no quedó guardada como «${cuisine}» (quedó «${updatedRestaurant?.cuisine ?? "sin valor"}»). Revisa que el script de categorías de restaurantes esté lanzado.`,
            );
          } else if (cuisine) {
            categoriesUpdated++;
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
            .select("id,cuisine")
            .single();

          if (insertRestaurantError) {
            recordFailure(
              `Error importando el restaurante ${name}: ${insertRestaurantError.message}`,
            );
            continue;
          }

          if (cuisine && insertedRestaurant?.cuisine === cuisine) {
            categoriesUpdated++;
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
          recordFailure(`Error buscando el hotel ${name}: ${existingHotelError.message}`);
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
            recordFailure(`Error actualizando el hotel ${name}: ${updateHotelError.message}`);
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
            recordFailure(`Error importando el hotel ${name}: ${insertHotelError.message}`);
            continue;
          }

          console.log("Hotel inserted successfully:", insertedHotel);
        }

        items++;
      } else {
        console.log("Skipping: unknown tipo", tipo);
      }
    } catch (err) {
      recordFailure(
        `Error inesperado importando ${tipo} ${name}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log("=== IMPORT COMPLETED ===");
  console.log("Cities created:", created, "Items imported or updated:", items);

  return {
    cities: created,
    items,
    categoriesUpdated,
    categoriesMissing,
    failures: failureMessages.length,
    failureMessages: failureMessages.slice(0, 5),
  };
}
