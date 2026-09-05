import { supabase } from "@/integrations/supabase/client";

type Row = Record<string, any>;

const COPY_SYSTEM_FIELDS = ["id", "user_id", "created_at", "updated_at"];

function copyFields(row: Row, extraFields: string[] = []) {
  const result = { ...row };
  for (const field of [...COPY_SYSTEM_FIELDS, ...extraFields]) delete result[field];
  return result;
}

async function insertRow(table: string, row: Row) {
  const { data, error } = await (supabase.from(table as any) as any).insert(row).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function copyCityContent(sourceCityId: string, newUserId: string, newCityId: string) {
  const [places, restaurants, hotels, routes] = await Promise.all([
    supabase.from("places").select("*").eq("city_id", sourceCityId),
    supabase.from("restaurants").select("*").eq("city_id", sourceCityId),
    supabase.from("hotels").select("*").eq("city_id", sourceCityId),
    supabase.from("city_routes").select("*").eq("city_id", sourceCityId).order("position").order("created_at"),
  ]);
  if (places.error) throw places.error;
  if (restaurants.error) throw restaurants.error;
  if (hotels.error) throw hotels.error;
  if (routes.error) throw routes.error;

  const placeIds = new Map<string, string>();
  const restaurantIds = new Map<string, string>();
  const hotelIds = new Map<string, string>();

  for (const item of (places.data ?? []) as Row[]) {
    const id = await insertRow("places", {
      ...copyFields(item, ["trip_id"]),
      user_id: newUserId,
      city_id: newCityId,
      trip_id: null,
      visibility: "private",
    });
    placeIds.set(item.id, id);
  }
  for (const item of (restaurants.data ?? []) as Row[]) {
    const id = await insertRow("restaurants", {
      ...copyFields(item, ["trip_id"]),
      user_id: newUserId,
      city_id: newCityId,
      trip_id: null,
      visibility: "private",
    });
    restaurantIds.set(item.id, id);
  }
  for (const item of (hotels.data ?? []) as Row[]) {
    const id = await insertRow("hotels", {
      ...copyFields(item, ["trip_id"]),
      user_id: newUserId,
      city_id: newCityId,
      trip_id: null,
      visibility: "private",
    });
    hotelIds.set(item.id, id);
  }

  for (const route of (routes.data ?? []) as Row[]) {
    const newRouteId = await insertRow("city_routes", {
      ...copyFields(route, ["trip_id"]),
      user_id: newUserId,
      city_id: newCityId,
      trip_id: null,
      visibility: "private",
    });
    const { data: days, error: daysError } = await supabase.from("city_route_days").select("*").eq("route_id", route.id).order("day_number");
    if (daysError) throw daysError;
    for (const day of (days ?? []) as Row[]) {
      const newDayId = await insertRow("city_route_days", {
        ...copyFields(day, ["route_id"]),
        route_id: newRouteId,
        user_id: newUserId,
      });
      const { data: stops, error: stopsError } = await supabase.from("city_route_stops").select("*").eq("day_id", day.id).order("position");
      if (stopsError) throw stopsError;
      for (const stop of (stops ?? []) as Row[]) {
        await insertRow("city_route_stops", {
          ...copyFields(stop, ["day_id", "place_id", "restaurant_id", "hotel_id"]),
          day_id: newDayId,
          user_id: newUserId,
          place_id: stop.place_id ? placeIds.get(stop.place_id) ?? null : null,
          restaurant_id: stop.restaurant_id ? restaurantIds.get(stop.restaurant_id) ?? null : null,
          hotel_id: stop.hotel_id ? hotelIds.get(stop.hotel_id) ?? null : null,
        });
      }
    }
  }
}

async function copyCityRow(sourceCity: Row, newUserId: string) {
  const newCityId = await insertRow("cities", {
    ...copyFields(sourceCity),
    user_id: newUserId,
    visibility: "private",
  });
  await copyCityContent(sourceCity.id, newUserId, newCityId);
  return newCityId;
}

export async function copyPublicCity(sourceCityId: string, newUserId: string) {
  const { data: sourceCity, error } = await supabase.from("cities").select("*").eq("id", sourceCityId).eq("visibility", "public").single();
  if (error) throw error;
  return copyCityRow(sourceCity as Row, newUserId);
}

export async function copyPublicTrip(sourceTripId: string, newUserId: string) {
  const { data: sourceTrip, error: tripError } = await supabase.from("trips").select("*").eq("id", sourceTripId).eq("visibility", "public").single();
  if (tripError) throw tripError;

  const { data: itinerary, error: itineraryError } = await supabase.from("trip_cities").select("*").eq("trip_id", sourceTripId).order("position");
  if (itineraryError) throw itineraryError;
  const sourceCityIds = [...new Set((itinerary ?? []).map((item: Row) => item.city_id).filter(Boolean))];
  const { data: sourceCities, error: citiesError } = sourceCityIds.length
    ? await supabase.from("cities").select("*").in("id", sourceCityIds)
    : { data: [], error: null };
  if (citiesError) throw citiesError;

  const newTripId = await insertRow("trips", {
    ...copyFields(sourceTrip as Row),
    user_id: newUserId,
    visibility: "private",
  });
  const cityIds = new Map<string, string>();
  for (const city of (sourceCities ?? []) as Row[]) cityIds.set(city.id, await copyCityRow(city, newUserId));

  for (const item of (itinerary ?? []) as Row[]) {
    const newCityId = cityIds.get(item.city_id);
    if (!newCityId) continue;
    await insertRow("trip_cities", {
      ...copyFields(item, ["trip_id", "city_id"]),
      trip_id: newTripId,
      city_id: newCityId,
    });
  }
  return newTripId;
}

export type PendingPublicCopy = { kind: "city" | "trip"; id: string };

const PENDING_COPY_KEY = "atlas-pending-public-copy";

export function savePendingPublicCopy(copy: PendingPublicCopy) {
  window.localStorage.setItem(PENDING_COPY_KEY, JSON.stringify(copy));
}

export function takePendingPublicCopy(): PendingPublicCopy | null {
  const raw = window.localStorage.getItem(PENDING_COPY_KEY);
  window.localStorage.removeItem(PENDING_COPY_KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PendingPublicCopy;
    return value && (value.kind === "city" || value.kind === "trip") && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

export async function executePendingPublicCopy(copy: PendingPublicCopy, userId: string) {
  return copy.kind === "city" ? copyPublicCity(copy.id, userId) : copyPublicTrip(copy.id, userId);
}
