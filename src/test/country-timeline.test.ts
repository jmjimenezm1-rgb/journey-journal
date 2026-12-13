import { describe, expect, it } from "vitest";
import { compareTimelineEntries, formatTimelineDate } from "@/lib/country-timeline";

describe("línea de tiempo de países", () => {
  it("ordena por fecha de visita de más antigua a más reciente", () => {
    const items = [
      { name: "Roma", date: "2024-07-01" },
      { name: "Cusco", date: "2023-03-10" },
      { name: "Lima", date: "2023-03-10" },
    ];

    expect(items.sort(compareTimelineEntries).map((item) => item.name)).toEqual(["Cusco", "Lima", "Roma"]);
  });

  it("coloca al final los elementos sin fecha", () => {
    const items = [
      { name: "Ávila", date: null },
      { name: "Zuheros", date: "2022-04-08" },
    ];

    expect(items.sort(compareTimelineEntries).map((item) => item.name)).toEqual(["Zuheros", "Ávila"]);
  });

  it("muestra mes y año sin cambiar el mes por la zona horaria", () => {
    expect(formatTimelineDate("2023-03-01")).toBe("Marzo de 2023");
    expect(formatTimelineDate(null)).toBe("Sin fecha");
  });
});
