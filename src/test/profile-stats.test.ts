import { describe, expect, it } from "vitest";
import { hoursFor, movementTotals } from "@/lib/profile-stats";

describe("coherencia del paseo y la tabla de transporte", () => {
  it("cuenta solo los kilómetros andando como paseo y convierte sus horas a días", () => {
    const totals = movementTotals([
      { key: "andando", km: 159230.45098458332 },
      { key: "bicicleta", km: 60000 },
    ]);
    expect(totals.walkingKm).toBe(159230.45098458332);
    expect(totals.walking).toBeCloseTo(1326.9204248715277, 8);
    expect(totals.walking * 24).toBeCloseTo(hoursFor("andando", totals.walkingKm), 8);
  });

  it("mantiene la bicicleta en el resto de medios sin perder kilómetros ni horas", () => {
    const rows = [
      { key: "andando", km: 120 },
      { key: "bicicleta", km: 600 },
      { key: "tren", km: 800 },
    ];
    const totals = movementTotals(rows);
    expect(totals.walking).toBe(1);
    expect(totals.travellingKm).toBe(1400);
    expect(totals.travelling).toBeCloseTo(28 / 24, 8);
    expect(totals.walkingKm + totals.travellingKm).toBe(1520);
    expect((totals.walking + totals.travelling) * 24).toBeCloseTo(
      rows.reduce((sum, row) => sum + hoursFor(row.key, row.km), 0), 8,
    );
  });

  it("no atribuye días de paseo a un perfil sin kilómetros andando", () => {
    expect(movementTotals([{ key: "bicicleta", km: 60000 }])).toEqual({
      walkingKm: 0, walking: 0, travellingKm: 60000, travelling: 100,
    });
    expect(movementTotals([])).toEqual({
      walkingKm: 0, walking: 0, travellingKm: 0, travelling: 0,
    });
  });
});