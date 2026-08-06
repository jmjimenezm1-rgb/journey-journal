import { supabase } from "@/integrations/supabase/client";
import { TRANSPORT_TO_PROFILE, haversineKm } from "@/lib/profile-stats";

const PROFILE_KM_FIELD: Record<string, string> = {
  tren: "km_tren",
  autobus: "km_autobus",
  coche: "km_coche",
  metro: "km_metro",
  barco: "km_barco",
  andando: "km_andando",
  bicicleta: "km_bicicleta",
};

/**
 * Al finalizar un viaje acumula los km recorridos por cada medio de transporte
 * en el perfil del usuario. Los km en avión se guardan además en el viaje.
 */
export async function applyFinishedTripKm(tripId: string): Promise<Record<string, number>> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return {};

  const { data: legs } = await supabase
    .from("transports")
    .select("tipo_transporte,origen:city_origen_id(lat,lng),destino:city_destino_id(lat,lng)")
    .eq("trip_id", tripId);

  const totals: Record<string, number> = {};
  for (const l of (legs ?? []) as any[]) {
    const o = l.origen, d = l.destino;
    if (!o?.lat || !o?.lng || !d?.lat || !d?.lng) continue;
    const km = haversineKm({ lat: Number(o.lat), lng: Number(o.lng) }, { lat: Number(d.lat), lng: Number(d.lng) });
    if (!km) continue;
    const key = TRANSPORT_TO_PROFILE[l.tipo_transporte] ?? "coche";
    totals[key] = (totals[key] ?? 0) + km;
  }
  if (!Object.keys(totals).length) return {};

  const { data: profile } = await supabase
    .from("profiles")
    .select("km_tren,km_autobus,km_coche,km_metro,km_barco,km_andando,km_bicicleta")
    .eq("id", user.id)
    .maybeSingle();

  const update: Record<string, number> = {};
  for (const [key, km] of Object.entries(totals)) {
    const field = PROFILE_KM_FIELD[key];
    if (!field) continue;
    update[field] = Number((profile as any)?.[field] ?? 0) + km;
  }
  if (Object.keys(update).length) {
    await supabase.from("profiles").update(update as never).eq("id", user.id);
  }

  if (totals.avion) {
    const { data: trip } = await supabase.from("trips").select("km_avion").eq("id", tripId).maybeSingle();
    await supabase.from("trips").update({ km_avion: Number(trip?.km_avion ?? 0) + totals.avion }).eq("id", tripId);
  }
  return totals;
}
