export type TimelineDatedEntry = {
  date: string | null;
  name: string;
};

/** Orden cronológico ascendente; los elementos sin fecha van al final. */
export function compareTimelineEntries(a: TimelineDatedEntry, b: TimelineDatedEntry) {
  if (a.date && b.date) {
    return a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "es");
  }
  if (a.date) return -1;
  if (b.date) return 1;
  return a.name.localeCompare(b.name, "es");
}

/** Formatea una fecha ISO sin desplazarla de mes por la zona horaria. */
export function formatTimelineDate(date: string | null) {
  if (!date) return "Sin fecha";
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return "Sin fecha";
  const formatted = parsed.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
