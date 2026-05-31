import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { GoogleMap, Marker, InfoWindow, useJsApiLoader } from "@react-google-maps/api";
import { supabase } from "@/integrations/supabase/client";
import { useMapsKey } from "@/hooks/useMapsKey";
import { Globe, MapPin } from "lucide-react";

export const Route = createFileRoute("/_authenticated/map")({
  head: () => ({ meta: [{ title: "Mapamundi · Atlas" }] }),
  ssr: false,
  component: MapPage,
});

const containerStyle = { width: "100%", height: "calc(100vh - 220px)", minHeight: "500px" };
const defaultCenter = { lat: 20, lng: 0 };

function MapPage() {
  const { data: keyData, isLoading: keyLoading } = useMapsKey();
  const { isLoaded } = useJsApiLoader({
    id: "google-map-script",
    googleMapsApiKey: keyData?.key ?? "",
  });

  const { data: cities } = useQuery({
    queryKey: ["cities-map"],
    queryFn: async () => {
      const { data } = await supabase.from("cities").select("id,name,country,lat,lng,description,cover_url");
      return data ?? [];
    },
  });

  const { data: places } = useQuery({
    queryKey: ["places-map"],
    queryFn: async () => {
      const { data } = await supabase.from("places").select("id,name,category,lat,lng,visited,city_id");
      return data ?? [];
    },
  });

  const [selected, setSelected] = useState<any>(null);

  const cityMarkers = useMemo(() => (cities ?? []).filter((c: any) => c.lat && c.lng), [cities]);
  const placeMarkers = useMemo(() => (places ?? []).filter((p: any) => p.lat && p.lng), [places]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Tu atlas</p>
        <h1 className="mt-2 font-display text-4xl font-bold">Mapamundi</h1>
        <p className="mt-2 text-muted-foreground">
          <Globe className="inline h-4 w-4" /> {cityMarkers.length} ciudades · {placeMarkers.length} lugares
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border shadow-soft">
        {keyLoading || !isLoaded || !keyData?.key ? (
          <div className="flex h-[500px] items-center justify-center bg-secondary">
            <p className="text-muted-foreground">{!keyData?.key && !keyLoading ? "Falta la clave de Google Maps" : "Cargando mapa…"}</p>
          </div>
        ) : (
          <GoogleMap mapContainerStyle={containerStyle} center={defaultCenter} zoom={2}>
            {cityMarkers.map((c: any) => (
              <Marker
                key={`c-${c.id}`}
                position={{ lat: Number(c.lat), lng: Number(c.lng) }}
                onClick={() => setSelected({ type: "city", ...c })}
              />
            ))}
            {placeMarkers.map((p: any) => (
              <Marker
                key={`p-${p.id}`}
                position={{ lat: Number(p.lat), lng: Number(p.lng) }}
                icon={
                  typeof google !== "undefined"
                    ? {
                        path: google.maps.SymbolPath.CIRCLE,
                        scale: 6,
                        fillColor: p.visited ? "#c97a3a" : "#999",
                        fillOpacity: 0.9,
                        strokeColor: "#fff",
                        strokeWeight: 2,
                      }
                    : undefined
                }
                onClick={() => setSelected({ type: "place", ...p })}
              />
            ))}
            {selected && (
              <InfoWindow position={{ lat: Number(selected.lat), lng: Number(selected.lng) }} onCloseClick={() => setSelected(null)}>
                <div className="min-w-[160px] p-1">
                  <p className="font-semibold">{selected.name}</p>
                  {selected.country && <p className="text-xs text-gray-600">{selected.country}</p>}
                  {selected.category && <p className="text-xs text-gray-600 capitalize">{selected.category}</p>}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        )}
      </div>
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1"><MapPin className="h-4 w-4 text-primary" /> Ciudad</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full bg-primary" /> Lugar visitado</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full bg-muted-foreground" /> Lugar pendiente</span>
      </div>
    </div>
  );
}