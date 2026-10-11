const BROWSER_KEY = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY as
  | string
  | undefined;
const TRACKING_ID = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID as
  | string
  | undefined;

type MapsWindow = Window & {
  google?: { maps?: { Map?: unknown } };
  __initAtlasMap?: () => void;
};

export const hasMapsKey = !!BROWSER_KEY;

let loader: Promise<void> | null = null;

export function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  const mapsWindow = window as MapsWindow;
  if (typeof mapsWindow.google?.maps?.Map === "function") return Promise.resolve();
  if (loader) return loader;
  if (!BROWSER_KEY) return Promise.reject(new Error("Falta la clave de Google Maps"));
  loader = new Promise<void>((resolve, reject) => {
    mapsWindow.__initAtlasMap = () => {
      if (typeof mapsWindow.google?.maps?.Map === "function") resolve();
      else reject(new Error("Google Maps no terminó de cargarse correctamente"));
    };
    const s = document.createElement("script");
    const ch = TRACKING_ID ? `&channel=${TRACKING_ID}` : "";
    s.src = `https://maps.googleapis.com/maps/api/js?key=${BROWSER_KEY}&libraries=places&loading=async&callback=__initAtlasMap${ch}`;
    s.async = true;
    s.onerror = () => reject(new Error("Error cargando Google Maps"));
    document.head.appendChild(s);
  });
  return loader;
}
