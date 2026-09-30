import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDown, ArrowUp, MapPin, Plus, Trash2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

type TripCityRow = {
  id: string;
  trip_id: string;
  city_id: string;
  position: number;
  cities: { id: string; name: string; country: string } | null;
};

export function TripCitiesManager({ tripId, canEdit }: { tripId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string>("");
  const [isReordering, setIsReordering] = useState(false);

  const { data: rows } = useQuery({
    queryKey: ["trip-cities", tripId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("id, trip_id, city_id, position, cities(id, name, country)")
        .eq("trip_id", tripId)
        .order("position", { ascending: true })
        .order("id", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as TripCityRow[];
    },
  });

  const { data: availableCities } = useQuery({
    queryKey: ["my-cities-for-trip"],
    enabled: canEdit,
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      const { data } = await supabase
        .from("cities")
        .select("id, name, country")
        .eq("user_id", user.id)
        .order("name");
      return data ?? [];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["trip-cities", tripId] });

  const normalizePositions = async (currentRows: TripCityRow[]) => {
    if (!currentRows.length) return;
    const temporaryBase = Math.max(currentRows.length, ...currentRows.map((r) => r.position)) + currentRows.length + 1;

    for (const [idx, row] of currentRows.entries()) {
      const { error } = await supabase.from("trip_cities").update({ position: temporaryBase + idx }).eq("id", row.id);
      if (error) throw error;
    }
    for (const [idx, row] of currentRows.entries()) {
      const { error } = await supabase.from("trip_cities").update({ position: idx }).eq("id", row.id);
      if (error) throw error;
    }
  };

  const addCity = async () => {
    if (!selected) return;
    await normalizePositions(rows ?? []);
    const nextPos = (rows?.length ?? 0);
    const { error } = await supabase
      .from("trip_cities")
      .insert({ trip_id: tripId, city_id: selected, position: nextPos });
    if (error) {
      if (error.code === "23505") toast.error("Esta ciudad ya está en el viaje");
      else toast.error(error.message);
    } else {
      toast.success("Ciudad añadida");
      setSelected("");
      invalidate();
    }
  };

  const removeCity = async (id: string) => {
    if (!confirm("¿Quitar esta ciudad del viaje?")) return;
    const { error } = await supabase.from("trip_cities").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      const remaining = (rows ?? []).filter((r) => r.id !== id);
      await normalizePositions(remaining);
      invalidate();
    }
  };

  const swap = async (indexA: number, indexB: number) => {
    if (!rows || isReordering) return;
    const a = rows[indexA];
    const b = rows[indexB];
    if (!a || !b) return;
    setIsReordering(true);

    try {
      // Repair old data and make the displayed index the source of truth.
      await normalizePositions(rows);
      const positionA = indexA;
      const positionB = indexB;
      const temporaryPosition = rows.length + 1;

      // Move one row out of the way first. This is required when
      // trip_cities has a unique constraint on (trip_id, position).
      const first = await supabase.from("trip_cities").update({ position: temporaryPosition }).eq("id", a.id);
      if (first.error) throw first.error;

      const second = await supabase.from("trip_cities").update({ position: positionA }).eq("id", b.id);
      if (second.error) {
        await supabase.from("trip_cities").update({ position: positionA }).eq("id", a.id);
        throw second.error;
      }

      const third = await supabase.from("trip_cities").update({ position: positionB }).eq("id", a.id);
      if (third.error) {
        await supabase.from("trip_cities").update({ position: positionB }).eq("id", b.id);
        await supabase.from("trip_cities").update({ position: positionA }).eq("id", a.id);
        throw third.error;
      }
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo reorganizar el itinerario");
      invalidate();
    } finally {
      setIsReordering(false);
    }
  };

  const usedIds = new Set((rows ?? []).map((r) => r.city_id));
  const selectable = (availableCities ?? []).filter((c) => !usedIds.has(c.id));

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold">Itinerario de ciudades</h2>
        <span className="text-xs text-muted-foreground">{rows?.length ?? 0} ciudad(es)</span>
      </div>

      {rows && rows.length > 0 ? (
        <ol className="space-y-2">
          {rows.map((r, idx) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl border border-border bg-background p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                {r.cities ? (
                  <Link
                    to="/cities/$id"
                    params={{ id: r.cities.id }}
                    search={{ tab: undefined } as any}
                    className="block truncate font-medium hover:text-primary"
                  >
                    {r.cities.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Ciudad eliminada</span>
                )}
                {r.cities?.country && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" /> {r.cities.country}
                  </p>
                )}
              </div>
              {canEdit && (
                <div className="flex items-center gap-1">
                  <Button size="icon" variant="ghost" disabled={isReordering || idx === 0} onClick={() => swap(idx, idx - 1)} aria-label="Subir">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" disabled={isReordering || idx === rows.length - 1} onClick={() => swap(idx, idx + 1)} aria-label="Bajar">
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => removeCity(r.id)} className="text-destructive" aria-label="Quitar">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay ciudades en este viaje.</p>
      )}

      {canEdit && (
        <div className="mt-5 flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[200px]">
            <Select value={selected} onValueChange={setSelected}>
              <SelectTrigger>
                <SelectValue placeholder={selectable.length ? "Selecciona una ciudad…" : "No hay más ciudades disponibles"} />
              </SelectTrigger>
              <SelectContent>
                {selectable.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name} · {c.country}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={addCity} disabled={!selected}>
            <Plus className="h-4 w-4" /> Añadir
          </Button>
          <Button asChild variant="outline">
            <Link to="/cities" search={{ new: true, trip: tripId } as any}>Crear nueva ciudad</Link>
          </Button>
        </div>
      )}
    </section>
  );
}
