import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Globe2, Maximize2, Minimize2, RotateCcw } from "lucide-react";
import { loadMaps, hasMapsKey } from "@/lib/gmaps";
import type { HomeCountryRow } from "@/lib/home-page";
import { countryFlagUrl } from "@/lib/country-flags";

/**
 * Mapamundi incrustado en la portada nueva («Mi mundo en cifras»).
 *
 * Reproduce la «vista mapa» de Países (polígonos coloreados por estado y
 * etiquetas con bandera y datos de visitas en un único overlay compartido,
 * con evitación de colisiones en pantalla) sin tocar aquella pantalla: el
 * núcleo se ha copiado aquí y se alimenta de los datos públicos de la
 * portada, que ya respetan el parámetro todos/un viajero de Admin.
 * A diferencia de Países, pinchar un país no navega: lo selecciona y el
 * mapa se actualiza (resalta, centra y muestra sus datos).
 */

const normCountry = (value?: string | null) =>
  (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

type DisplayMetric = "visits" | "lived";
const MAP_METRICS = new Set<DisplayMetric>(["visits", "lived"]);

const GEOJSON_URL =
  "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

function geoCountryKey(value?: string | null) {
  const key = normCountry(value).replace(/\s+/g, "");
  const aliases: Record<string, string> = {
    alemania: "germany",
    brasil: "brazil",
    belgica: "belgium",
    canada: "canada",
    croacia: "croatia",
    egipto: "egypt",
    espana: "spain",
    estadosunidos: "unitedstatesofamerica",
    francia: "france",
    grecia: "greece",
    hungria: "hungary",
    india: "india",
    irlanda: "ireland",
    islandia: "iceland",
    italia: "italy",
    japon: "japan",
    mexico: "mexico",
    noruega: "norway",
    paisesbajos: "netherlands",
    peru: "peru",
    polonia: "poland",
    portugal: "portugal",
    reinounido: "unitedkingdom",
    republicacheca: "czechia",
    rumania: "romania",
    rusia: "russia",
    suecia: "sweden",
    suiza: "switzerland",
    tailandia: "thailand",
    turquia: "turkey",
    ucrania: "ukraine",
    coreadelsur: "southkorea",
    sudafrica: "southafrica",
    guatemala: "guatemala",
    nicaragua: "nicaragua",
    costarica: "costarica",
    panama: "panama",
    republicadominicana: "dominicanrepublic",
    filipinas: "philippines",
  };
  return aliases[key] ?? key;
}

function statusColor(status: HomeCountryRow["status"]) {
  if (status === "ongoing") return "#16a34a";
  if (status === "planned") return "#2563eb";
  return "#dc2626";
}

function metricText(row: HomeCountryRow, metrics: Set<DisplayMetric>) {
  const values: string[] = [];
  if (metrics.has("visits")) values.push(`${Math.round(row.visits)}v`);
  if (metrics.has("lived"))
    values.push(row.livedYears < 1 ? `${Math.round(row.days)}d` : `${Math.round(row.livedYears)}a`);
  return values.join(" / ");
}

function createCountryFlagOverlays(
  g: any,
  map: any,
  rows: HomeCountryRow[],
  metrics: Set<DisplayMetric>,
  onClick: (row: HomeCountryRow) => void,
) {
  const OverlayView = g.maps.OverlayView;
  const labelHeight = 30;
  const collisionGap = 6;

  // Prioritize the open side of each landmass, then fan out in rings if crowded.
  // The continental centers are stable across users and zoom levels; unlike a
  // centroid of visited countries, a solitary country still points outwards.
  function continentCenter(lat: number, lng: number) {
    if (lng < -30) {
      if (lat < 9) return { lat: -16, lng: -60 }; // South America
      return { lat: 44, lng: -101 }; // North/Central America
    }
    if (lng > 110 && lat < -10) return { lat: -25, lng: 134 }; // Oceania
    if (lng < 35 && lat < 36) return { lat: 2, lng: 20 }; // Africa
    if (lng < 40 && lat >= 36) return { lat: 52, lng: 14 }; // Europe
    return { lat: 35, lng: 90 }; // Asia
  }

  function candidateOffsets(
    point: { x: number; y: number },
    center: { x: number; y: number },
    width: number,
  ) {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const angle = Math.atan2(dy, dx);
    const base = Math.max(38, width / 2 + 12);
    const candidates: Array<{ x: number; y: number; preference: number }> = [];
    for (const ring of [0, 1, 2, 3, 4, 5, 6, 7]) {
      for (const [turn, bias] of [
        [0, 0],
        [-0.55, 8],
        [0.55, 8],
        [-1.1, 18],
        [1.1, 18],
        [-1.6, 30],
        [1.6, 30],
      ] as const) {
        const radius = base + ring * 38;
        candidates.push({
          x: Math.round(Math.cos(angle + turn) * radius),
          y: Math.round(Math.sin(angle + turn) * radius),
          preference: bias + ring * 12,
        });
      }
    }
    // Last resort: use the inward side rather than pile labels on top of one another.
    for (const turn of [-2.2, 2.2, Math.PI]) {
      for (const ring of [0, 1, 2, 3, 4, 5]) {
        const radius = base + ring * 38;
        candidates.push({
          x: Math.round(Math.cos(angle + turn) * radius),
          y: Math.round(Math.sin(angle + turn) * radius),
          preference: 55 + ring * 12,
        });
      }
    }
    return candidates;
  }

  type FlagElement = {
    row: HomeCountryRow;
    button: HTMLButtonElement;
    label: HTMLSpanElement;
    leader: HTMLSpanElement;
    width: number;
  };

  class CountryFlagsOverlay extends OverlayView {
    private elements: FlagElement[] = [];

    onAdd() {
      const pane = this.getPanes().overlayMouseTarget;
      this.elements = rows.map((row) => {
        const button = document.createElement("button");
        button.type = "button";
        button.title = `${row.country}${metricText(row, metrics) ? ` · ${metricText(row, metrics)}` : ""}`;
        button.setAttribute("aria-label", button.title);
        button.style.position = "absolute";
        button.style.width = "1px";
        button.style.height = "1px";
        button.style.padding = "0";
        button.style.border = "0";
        button.style.background = "transparent";
        button.style.color = "var(--foreground)";
        button.style.cursor = "pointer";

        const leader = document.createElement("span");
        leader.style.position = "absolute";
        leader.style.left = "0";
        leader.style.top = "0";
        leader.style.height = "1px";
        leader.style.background = "color-mix(in oklch, var(--foreground) 58%, transparent)";
        leader.style.transformOrigin = "0 50%";
        leader.style.pointerEvents = "auto";

        const anchor = document.createElement("span");
        anchor.style.position = "absolute";
        anchor.style.left = "-3px";
        anchor.style.top = "-3px";
        anchor.style.width = "7px";
        anchor.style.height = "7px";
        anchor.style.border = "1px solid var(--card)";
        anchor.style.borderRadius = "999px";
        anchor.style.background = statusColor(row.status);
        anchor.style.boxShadow =
          "0 1px 3px color-mix(in oklch, var(--foreground) 28%, transparent)";

        const label = document.createElement("span");
        label.style.position = "absolute";
        label.style.display = "flex";
        label.style.alignItems = "center";
        label.style.gap = "3px";
        label.style.width = "max-content";
        label.style.minWidth = "76px";
        label.style.height = `${labelHeight}px`;
        label.style.padding = "3px";
        label.style.border = "1px solid color-mix(in oklch, var(--foreground) 24%, transparent)";
        label.style.borderRadius = "5px";
        label.style.background = "color-mix(in oklch, var(--card) 92%, transparent)";
        label.style.boxShadow = "0 2px 6px color-mix(in oklch, var(--foreground) 18%, transparent)";
        label.style.backdropFilter = "blur(3px)";
        label.style.transition = "box-shadow 150ms ease, transform 150ms ease";

        const image = countryFlagUrl(row.country);
        if (image) {
          const flag = document.createElement("img");
          flag.src = image;
          flag.alt = "";
          flag.style.display = "block";
          flag.style.width = "22px";
          flag.style.height = "15px";
          flag.style.flex = "0 0 auto";
          flag.style.borderRadius = "2px";
          flag.style.objectFit = "cover";
          label.appendChild(flag);
        }

        const value = document.createElement("span");
        value.textContent = metricText(row, metrics) || "•";
        value.style.minWidth = "13px";
        value.style.color = "var(--foreground)";
        value.style.font = "700 10px/1 var(--font-sans)";
        value.style.textAlign = "center";
        value.style.whiteSpace = "nowrap";
        label.appendChild(value);

        button.addEventListener("mouseenter", () => {
          label.style.boxShadow =
            "0 3px 10px color-mix(in oklch, var(--foreground) 28%, transparent)";
        });
        button.addEventListener("mouseleave", () => {
          label.style.boxShadow =
            "0 2px 6px color-mix(in oklch, var(--foreground) 18%, transparent)";
        });
        button.addEventListener("click", () => onClick(row));
        button.append(leader, anchor, label);
        pane.appendChild(button);
        return {
          row,
          button,
          label,
          leader,
          width: Math.ceil(label.getBoundingClientRect().width),
        };
      });
    }

    draw() {
      const projection = this.getProjection();
      if (!projection) return;
      const placed: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      const viewport = map.getDiv().getBoundingClientRect();

      const projected = this.elements.flatMap((item) => {
        const point = projection.fromLatLngToDivPixel(
          new g.maps.LatLng(item.row.lat, item.row.lng),
        );
        return point ? [{ item, point }] : [];
      });

      projected.sort((a, b) => a.point.x - b.point.x || a.point.y - b.point.y);
      projected.forEach(({ item, point }) => {
        const width = item.width;
        const continent = continentCenter(item.row.lat ?? 0, item.row.lng ?? 0);
        const center = projection.fromLatLngToDivPixel(
          new g.maps.LatLng(continent.lat, continent.lng),
        );
        const containerPoint = projection.fromLatLngToContainerPixel(
          new g.maps.LatLng(item.row.lat, item.row.lng),
        );
        const candidates = candidateOffsets(point, center ?? { x: point.x, y: point.y - 1 }, width);
        const boxFor = (offset: { x: number; y: number }) => ({
          left: point.x + offset.x - width / 2 - collisionGap,
          right: point.x + offset.x + width / 2 + collisionGap,
          top: point.y + offset.y - labelHeight / 2 - collisionGap,
          bottom: point.y + offset.y + labelHeight / 2 + collisionGap,
        });
        const inView = (offset: { x: number; y: number }) => {
          if (!containerPoint) return true;
          return (
            containerPoint.x + offset.x - width / 2 >= 2 &&
            containerPoint.x + offset.x + width / 2 <= viewport.width - 2 &&
            containerPoint.y + offset.y - labelHeight / 2 >= 2 &&
            containerPoint.y + offset.y + labelHeight / 2 <= viewport.height - 2
          );
        };
        const offset =
          candidates
            .filter(
              (candidate) =>
                !placed.some((other) => {
                  const box = boxFor(candidate);
                  return (
                    box.left < other.right &&
                    box.right > other.left &&
                    box.top < other.bottom &&
                    box.bottom > other.top
                  );
                }),
            )
            .sort(
              (a, b) =>
                Number(!inView(a)) * 1000 +
                a.preference -
                (Number(!inView(b)) * 1000 + b.preference),
            )[0] ?? candidates[0];
        placed.push({
          left: point.x + offset.x - width / 2 - collisionGap,
          right: point.x + offset.x + width / 2 + collisionGap,
          top: point.y + offset.y - labelHeight / 2 - collisionGap,
          bottom: point.y + offset.y + labelHeight / 2 + collisionGap,
        });

        const distance = Math.hypot(offset.x, offset.y);
        const angle = (Math.atan2(offset.y, offset.x) * 180) / Math.PI;
        const edgeDistance = Math.min(
          width / 2 / Math.max(Math.abs(offset.x / distance), 0.001),
          labelHeight / 2 / Math.max(Math.abs(offset.y / distance), 0.001),
        );
        item.button.style.left = `${point.x}px`;
        item.button.style.top = `${point.y}px`;
        item.label.style.transform = `translate(${offset.x - width / 2}px, ${offset.y - labelHeight / 2}px)`;
        item.leader.style.width = `${Math.max(0, distance - edgeDistance - 3)}px`;
        item.leader.style.transform = `rotate(${angle}deg)`;
      });
    }

    onRemove() {
      this.elements.forEach(({ button }) => button.remove());
      this.elements = [];
    }
  }
  const overlay = new CountryFlagsOverlay();
  overlay.setMap(map);
  return overlay;
}

let geoJsonPromise: Promise<any> | null = null;
function loadGeoJson(): Promise<any> {
  if (!geoJsonPromise) {
    geoJsonPromise = fetch(GEOJSON_URL).then((response) => {
      if (!response.ok) throw new Error("No se pudo cargar el mapa geográfico de países.");
      return response.json();
    });
    geoJsonPromise.catch(() => {
      geoJsonPromise = null;
    });
  }
  return geoJsonPromise;
}

const LARGE_COUNTRIES = new Set([
  "rusia",
  "estadosunidos",
  "canada",
  "brasil",
  "australia",
  "china",
  "argentina",
  "mexico",
]);

export default function HomeWorldMap({
  rows,
  selectedCountry,
  onSelectCountry,
}: {
  rows: HomeCountryRow[];
  selectedCountry: string | null;
  onSelectCountry: (country: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const overlayRef = useRef<any>(null);
  const selectedRef = useRef<string | null>(selectedCountry);
  selectedRef.current = selectedCountry;
  const onSelectRef = useRef(onSelectCountry);
  onSelectRef.current = onSelectCountry;
  const [nearViewport, setNearViewport] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const selectedRow = rows.find((row) => row.country === selectedCountry) ?? null;

  // Carga diferida: el mapa (Google Maps + GeoJSON) solo se pide cuando la
  // sección se acerca a la pantalla, para no penalizar el hero.
  useEffect(() => {
    const node = containerRef.current;
    if (!node || nearViewport) return;
    if (typeof IntersectionObserver === "undefined") {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [nearViewport]);

  const styleFeature = (byCountry: Map<string, HomeCountryRow>) => (feature: any) => {
    const key = geoCountryKey(
      feature.getProperty("ADMIN") || feature.getProperty("NAME") || feature.getProperty("name"),
    );
    const row = byCountry.get(key);
    const selected = selectedRef.current;
    const isSelected = Boolean(row && selected && row.country === selected);
    const color = row ? statusColor(row.status) : "#94a3b8";
    return {
      fillColor: color,
      fillOpacity: isSelected ? 0.75 : row ? (selected ? 0.18 : 0.52) : 0.04,
      strokeColor: isSelected ? "#7c2d12" : color,
      strokeOpacity: row ? 0.9 : 0.25,
      strokeWeight: isSelected ? 2.4 : row ? 1.2 : 0.5,
      zIndex: isSelected ? 2 : 1,
    };
  };

  const refreshFlags = (g: any, map: any) => {
    overlayRef.current?.setMap(null);
    overlayRef.current = null;
    const selected = selectedRef.current;
    const flagRows = rows.filter(
      (row) =>
        row.lat != null &&
        row.lng != null &&
        (selected
          ? row.country === selected
          : row.status === "visited" || row.status === "ongoing"),
    );
    if (flagRows.length) {
      overlayRef.current = createCountryFlagOverlays(g, map, flagRows, MAP_METRICS, (row) =>
        onSelectRef.current(row.country),
      );
    }
  };

  useEffect(() => {
    if (!nearViewport) return;
    if (!hasMapsKey) {
      setStatus("error");
      setError("Falta la clave de Google Maps.");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setError(null);
    Promise.all([loadMaps(), loadGeoJson()])
      .then(([, geojson]) => {
        if (cancelled || !containerRef.current) return;
        const g = (window as any).google;
        const map = new g.maps.Map(containerRef.current, {
          zoom: 2,
          center: { lat: 20, lng: 0 },
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          scrollwheel: false,
        });
        mapRef.current = map;
        const byCountry = new Map(rows.map((row) => [geoCountryKey(row.country), row]));
        map.data.addGeoJson(geojson);
        map.data.setStyle(styleFeature(byCountry));
        map.data.addListener("click", (event: any) => {
          const key = geoCountryKey(
            event.feature.getProperty("ADMIN") ||
              event.feature.getProperty("NAME") ||
              event.feature.getProperty("name"),
          );
          const row = byCountry.get(key);
          onSelectRef.current(row ? row.country : null);
        });
        refreshFlags(g, map);
        if (selectedRef.current) {
          const row = rows.find((r) => r.country === selectedRef.current);
          if (row?.lat != null && row?.lng != null) {
            map.panTo({ lat: row.lat, lng: row.lng });
            map.setZoom(LARGE_COUNTRIES.has(normCountry(row.country).replace(/\s+/g, "")) ? 3 : 4);
          }
        }
        setStatus("ready");
      })
      .catch((e) => {
        if (!cancelled) {
          setStatus("error");
          setError(e instanceof Error ? e.message : "No se pudo cargar el mapamundi.");
        }
      });
    return () => {
      cancelled = true;
      overlayRef.current?.setMap(null);
      overlayRef.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearViewport, rows, attempt]);

  // Al pinchar un país en los filtros (o en el propio mapa) se actualiza:
  // resalta su polígono, centra, acerca y deja solo su etiqueta con bandera.
  useEffect(() => {
    const map = mapRef.current;
    const g = (window as any).google;
    if (!map || !g?.maps || status !== "ready") return;
    const byCountry = new Map(rows.map((row) => [geoCountryKey(row.country), row]));
    map.data.setStyle(styleFeature(byCountry));
    refreshFlags(g, map);
    if (selectedRow?.lat != null && selectedRow?.lng != null) {
      map.panTo({ lat: selectedRow.lat, lng: selectedRow.lng });
      map.setZoom(
        LARGE_COUNTRIES.has(normCountry(selectedRow.country).replace(/\s+/g, "")) ? 3 : 4,
      );
    } else if (!selectedCountry) {
      map.panTo({ lat: 20, lng: 0 });
      map.setZoom(2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCountry, status]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (mapRef.current && (window as any).google?.maps?.event) {
        (window as any).google.maps.event.trigger(mapRef.current, "resize");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFullscreen]);

  const selectedFlag = selectedRow ? countryFlagUrl(selectedRow.country) : null;

  return (
    <div className={isFullscreen ? "fixed inset-0 z-[100] bg-background p-2 sm:p-4" : "relative"}>
      <div
        ref={containerRef}
        role="application"
        aria-label={
          selectedRow
            ? `Mapamundi centrado en ${selectedRow.country}`
            : "Mapamundi con los países visitados coloreados"
        }
        className={
          isFullscreen
            ? "h-[calc(100dvh-1rem)] w-full overflow-hidden rounded-xl border border-border bg-secondary sm:h-[calc(100dvh-2rem)]"
            : "h-[380px] w-full overflow-hidden rounded-3xl border border-border bg-secondary shadow-soft lg:h-[520px]"
        }
      />
      {status === "loading" && (
        <div
          className="absolute inset-0 grid place-items-center rounded-3xl bg-secondary/70 text-sm text-muted-foreground"
          aria-busy="true"
        >
          <span className="inline-flex items-center gap-2">
            <Globe2 className="h-5 w-5 animate-pulse text-primary" aria-hidden="true" />
            Cargando el mapamundi…
          </span>
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 grid place-items-center rounded-3xl bg-secondary/80 p-6 text-center">
          <div>
            <Globe2 className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm text-muted-foreground">
              {error ?? "No se pudo cargar el mapamundi."}
            </p>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:brightness-110"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reintentar
            </button>
          </div>
        </div>
      )}
      {selectedRow && status === "ready" && (
        // En móvil la tarjeta va encima del mapa y fuera de él (la pinta la
        // portada); sobre el mapa solo en web o a pantalla completa.
        <div
          className={`absolute left-3 top-3 z-10 max-w-[calc(100%-5.5rem)] rounded-2xl border border-border bg-card/95 p-4 shadow-soft backdrop-blur ${
            isFullscreen ? "" : "hidden lg:block"
          }`}
        >
          <p className="flex items-center gap-2 font-display text-lg font-bold">
            {selectedFlag && (
              <img
                src={selectedFlag}
                alt={`Bandera de ${selectedRow.country}`}
                className="h-4 w-6 rounded-sm object-cover shadow-sm"
              />
            )}
            {selectedRow.country}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {selectedRow.cities} {selectedRow.cities === 1 ? "ciudad" : "ciudades"} ·{" "}
            {selectedRow.trips} {selectedRow.trips === 1 ? "viaje" : "viajes"} ·{" "}
            {Math.round(selectedRow.visits)}{" "}
            {Math.round(selectedRow.visits) === 1 ? "vez" : "veces"}
            {selectedRow.days > 0
              ? ` · ${Math.round(selectedRow.days).toLocaleString("es-ES")} días`
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to="/explore/countries/$country"
              params={{ country: selectedRow.country }}
              search={{ view: "table", countryTab: "cities" } as never}
              className="rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground transition hover:brightness-110"
            >
              Ver {selectedRow.country}
            </Link>
            <button
              type="button"
              onClick={() => onSelectCountry(null)}
              className="rounded-full border border-border bg-secondary/60 px-3.5 py-1.5 text-sm font-medium transition hover:bg-secondary"
            >
              Vista general
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setIsFullscreen((value) => !value)}
        aria-label={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
        title={isFullscreen ? "Salir de pantalla completa" : "Ver mapa a pantalla completa"}
        className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background/95 text-foreground shadow-md transition hover:bg-accent focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {isFullscreen ? (
          <Minimize2 className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Maximize2 className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
