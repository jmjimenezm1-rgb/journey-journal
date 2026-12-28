import { useEffect, useRef } from "react";
import { hasMapsKey, loadMaps } from "@/lib/gmaps";

export interface MapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

/** Mapa con puntos encadenados por una línea de puntos, en orden. */
export function PointsMap({
  points,
  onPointClick,
  zoom = 5,
  className = "h-72 w-full rounded-2xl border border-border",
}: {
  points: MapPoint[];
  onPointClick?: (p: MapPoint) => void;
  zoom?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const clickRef = useRef(onPointClick);
  clickRef.current = onPointClick;

  useEffect(() => {
    let cancelled = false;
    if (!ref.current || points.length === 0) return;
    loadMaps()
      .then(() => {
        if (cancelled || !ref.current) return;
        const g = (window as any).google;
        const bounds = new g.maps.LatLngBounds();
        const map = new g.maps.Map(ref.current, {
          zoom,
          center: { lat: points[0].lat, lng: points[0].lng },
          mapTypeControl: false,
          streetViewControl: false,
        });
        points.forEach((p, i) => {
          bounds.extend({ lat: p.lat, lng: p.lng });
          const marker = new g.maps.Marker({
            map,
            position: { lat: p.lat, lng: p.lng },
            title: `${i + 1}. ${p.name}`,
            label: { text: String(i + 1), color: "#fff", fontSize: "12px" },
          });
          marker.addListener("click", () => clickRef.current?.(p));
        });
        if (points.length > 1) {
          new g.maps.Polyline({
            map,
            path: points.map((p) => ({ lat: p.lat, lng: p.lng })),
            strokeOpacity: 0,
            icons: [
              {
                icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, scale: 3 },
                offset: "0",
                repeat: "14px",
              },
            ],
          });
          map.fitBounds(bounds, 48);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [points, zoom]);

  if (!hasMapsKey) {
    return (
      <div className={`${className} flex items-center justify-center text-sm text-muted-foreground`}>
        Mapa no disponible
      </div>
    );
  }
  if (points.length === 0) {
    return (
      <div className={`${className} flex items-center justify-center text-sm text-muted-foreground`}>
        Sin ubicaciones geolocalizadas
      </div>
    );
  }
  return <div ref={ref} className={className} data-pdf-map-points={JSON.stringify(points)} />;
}
