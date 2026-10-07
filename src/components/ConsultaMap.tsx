import { useEffect, useRef } from "react";
import { hasMapsKey, loadMaps } from "@/lib/gmaps";

export interface ConsultaPlace {
  name: string;
  description?: string;
  address?: string;
  google_maps_url?: string;
  google_rating?: number;
  phone?: string;
  lat: number;
  lng: number;
}

/**
 * Mapa interactivo de Google Maps para las consultas de ciudad.
 * Primer clic en un marcador: muestra el nombre del lugar.
 * Segundo clic sobre el mismo marcador: abre el lugar en Google Maps.
 */
export function ConsultaMap({
  places,
  className = "h-80 w-full rounded-2xl border border-border",
}: {
  places: ConsultaPlace[];
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!ref.current || places.length === 0) return;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const bounds = new g.maps.LatLngBounds();
        const map = new g.maps.Map(ref.current, {
          zoom: 13,
          center: { lat: places[0].lat, lng: places[0].lng },
          mapTypeControl: false,
          streetViewControl: false,
        });
        const info = new g.maps.InfoWindow();
        let selected: string | null = null;

        places.forEach((p, i) => {
          bounds.extend({ lat: p.lat, lng: p.lng });
          const marker = new g.maps.Marker({
            map,
            position: { lat: p.lat, lng: p.lng },
            title: p.name,
            label: { text: String(i + 1), color: "#fff", fontSize: "12px" },
          });
          const key = `${p.name}-${i}`;
          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            [p.name, p.address].filter(Boolean).join(", "),
          )}`;
          marker.addListener("click", () => {
            if (selected === key) {
              window.open(mapsUrl, "_blank", "noopener,noreferrer");
              return;
            }
            selected = key;
            info.setContent(
              `<div style="font-size:13px;max-width:220px">
                 <strong>${p.name.replace(/</g, "&lt;")}</strong>
                 ${p.address ? `<div style="opacity:.7">${p.address.replace(/</g, "&lt;")}</div>` : ""}
                 <div style="margin-top:4px;opacity:.7">Toca de nuevo para abrir en Google Maps</div>
               </div>`,
            );
            info.open({ map, anchor: marker });
          });
        });

        info.addListener("closeclick", () => {
          selected = null;
        });
        if (places.length > 1) map.fitBounds(bounds, 48);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [places]);

  if (!hasMapsKey || places.length === 0) return null;
  return <div ref={ref} className={className} />;
}
