import { jsPDF } from "jspdf";

export interface TripProposal {
  narrativa: string;
  json: {
    viaje?: Record<string, unknown>;
    ciudades?: Array<Record<string, unknown>>;
    lugares_interes?: Array<Record<string, unknown>>;
    restaurantes?: Array<Record<string, unknown>>;
    hoteles?: Array<Record<string, unknown>>;
    transportes?: Array<Record<string, unknown>>;
    presupuesto?: Record<string, unknown>;
  };
}

function slug(s: string) {
  return (s || "viaje").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function buildProposalPDF(p: TripProposal, name: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  let y = margin;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(name || "Propuesta de viaje", margin, y);
  y += 24;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(p.narrativa || "", width);
  for (const line of lines) {
    if (y > doc.internal.pageSize.getHeight() - margin) {
      doc.addPage();
      y = margin;
    }
    doc.text(line, margin, y);
    y += 15;
  }
  const section = (title: string, rows?: Array<Record<string, unknown>>, cols?: string[]) => {
    if (!rows || !rows.length) return;
    doc.addPage();
    y = margin;
    doc.setFont("helvetica", "bold"); doc.setFontSize(14);
    doc.text(title, margin, y); y += 20;
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    const keys = cols ?? Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    for (const r of rows) {
      const txt = keys.map((k) => `${k}: ${String(r[k] ?? "")}`).join(" · ");
      const wrapped = doc.splitTextToSize(txt, width);
      for (const l of wrapped) {
        if (y > doc.internal.pageSize.getHeight() - margin) { doc.addPage(); y = margin; }
        doc.text(l, margin, y); y += 13;
      }
      y += 4;
    }
  };
  section("Ciudades", p.json.ciudades, ["orden", "nombre", "pais", "dias"]);
  section("Lugares de interés", p.json.lugares_interes, ["ciudad", "nombre", "categoria", "motivo_visita", "horario_visita", "google_maps_url"]);
  section("Restaurantes", p.json.restaurantes, ["ciudad", "nombre", "cocina", "motivo_visita", "horario", "google_maps_url"]);
  section("Hoteles", p.json.hoteles, ["ciudad", "nombre", "zona", "checkin", "checkout", "google_maps_url"]);
  section("Transportes", p.json.transportes, ["origen", "destino", "tipo", "fecha", "salida", "llegada", "coste"]);
  return doc;
}

export function exportProposalPDF(p: TripProposal, name: string) {
  buildProposalPDF(p, name).save(`${slug(name)}.pdf`);
}

export function proposalPDFBlob(p: TripProposal, name: string): Blob {
  return buildProposalPDF(p, name).output("blob");
}

function buildProposalWord(p: TripProposal, name: string): string {
  // Genera un .doc como HTML — abre nativamente en Word / LibreOffice.
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(name)}</title>
  <style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;padding:24px;} h1{font-size:20pt;} pre{white-space:pre-wrap;font-family:inherit;} table{border-collapse:collapse;width:100%;margin:8px 0;} th,td{border:1px solid #999;padding:4px 8px;font-size:10pt;text-align:left;}</style>
  </head><body>
  <h1>${escapeHtml(name || "Propuesta de viaje")}</h1>
  <pre>${escapeHtml(p.narrativa || "")}</pre>
  ${renderTable("Ciudades", p.json.ciudades)}
  ${renderTable("Lugares de interés", p.json.lugares_interes)}
  ${renderTable("Restaurantes", p.json.restaurantes)}
  ${renderTable("Hoteles", p.json.hoteles)}
  ${renderTable("Transportes", p.json.transportes)}
  ${p.json.presupuesto ? `<h2>Presupuesto</h2><pre>${escapeHtml(JSON.stringify(p.json.presupuesto, null, 2))}</pre>` : ""}
  </body></html>`;
  return html;
}

export function proposalWordBlob(p: TripProposal, name: string): Blob {
  return new Blob(["\ufeff", buildProposalWord(p, name)], { type: "application/msword" });
}

export function exportProposalWord(p: TripProposal, name: string) {
  const blob = proposalWordBlob(p, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slug(name)}.doc`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function proposalSlug(name: string) {
  return slug(name);
}

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function renderTable(title: string, rows?: Array<Record<string, unknown>>) {
  if (!rows || !rows.length) return "";
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return `<h2>${escapeHtml(title)}</h2><table><thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${escapeHtml(String(r[c] ?? ""))}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

export function parseProposal(raw: string): TripProposal {
  const narrMatch = raw.match(/===\s*NARRATIVA\s*===\s*([\s\S]*?)(?:===\s*JSON\s*===|$)/i);
  const jsonMatch = raw.match(/===\s*JSON\s*===\s*([\s\S]*)$/i);
  const narrativa = (narrMatch?.[1] ?? raw).trim();
  let json: TripProposal["json"] = {};
  if (jsonMatch) {
    let t = jsonMatch[1].trim();
    // strip code fences
    t = t.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
    try {
      json = JSON.parse(t);
    } catch {
      // try to extract first {...} block
      const m = t.match(/\{[\s\S]*\}/);
      if (m) {
        try { json = JSON.parse(m[0]); } catch { /* ignore */ }
      }
    }
  }
  return { narrativa, json };
}

export function bookingSearchUrl(city: string, checkin?: string | null, checkout?: string | null, adults = 2) {
  const p = new URLSearchParams({ ss: city, group_adults: String(adults) });
  if (checkin) p.set("checkin", checkin);
  if (checkout) p.set("checkout", checkout);
  return `https://www.booking.com/searchresults.html?${p.toString()}`;
}

export function transportSearchUrl(tipo: string, origen: string, destino: string, fecha?: string | null) {
  const q = encodeURIComponent(`${tipo} de ${origen} a ${destino}${fecha ? ` el ${fecha}` : ""}`);
  if (tipo === "flight") {
    return `https://www.google.com/travel/flights?q=${q}`;
  }
  if (tipo === "train") {
    return `https://www.thetrainline.com/es/buscar/${encodeURIComponent(origen)}/${encodeURIComponent(destino)}`;
  }
  return `https://www.rome2rio.com/es/map/${encodeURIComponent(origen)}/${encodeURIComponent(destino)}`;
}