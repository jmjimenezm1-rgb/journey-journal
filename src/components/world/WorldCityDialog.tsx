import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, MapPin, Navigation } from "lucide-react";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import { hasMapsKey, loadMaps } from "@/lib/gmaps";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type WorldCityDialogProps = {
  cityId: string;
  publicMode: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenCity: () => void;
  onOpenTrip: (tripId: string) => void;
};

const GEOJSON_URL = "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson";

function countryKey(value?: string | null) {
  const key = String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "");
  const aliases: Record<string, string> = {
    espana: "spain", brasil: "brazil", alemania: "germany", francia: "france", italia: "italy",
    reinounido: "unitedkingdom", republicadominicana: "dominicanrepublic", filipinas: "philippines",
    republicacheca: "czechia", paisesbajos: "netherlands", egipto: "egypt", estadosunidos: "unitedstatesofamerica",
  };
  return aliases[key] ?? key;
}

function countryRegion(country?: string | null) {
  const key = countryKey(country);
  if (["venezuela", "colombia", "ecuador", "peru", "bolivia", "chile", "argentina", "uruguay", "brazil", "paraguay"].includes(key)) return { lat: -8, lng: -62, zoom: 3.4 };
  if (["mexico", "unitedstatesofamerica", "canada", "guatemala", "nicaragua", "costarica", "panama", "cuba", "dominicanrepublic"].includes(key)) return { lat: 24, lng: -102, zoom: 3.2 };
  if (["spain", "portugal", "france", "italy", "germany", "unitedkingdom", "ireland", "netherlands", "belgium", "switzerland", "austria", "czechia", "poland"].includes(key)) return { lat: 49, lng: 10, zoom: 3.8 };
  if (["egypt", "morocco", "southafrica"].includes(key)) return { lat: 15, lng: 20, zoom: 3.2 };
  if (["india", "thailand", "philippines", "indonesia", "malaysia", "singapore", "japan", "china", "southkorea"].includes(key)) return { lat: 20, lng: 105, zoom: 3.2 };
  return { lat: 20, lng: 0, zoom: 2.2 };
}

function CityMaps({ city }: { city: any }) {
  const countryRef = useRef<HTMLDivElement>(null);
  const cityRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasMapsKey || city.lat == null || city.lng == null) return;
    let cancelled = false;
    void loadMaps().then(async () => {
      if (cancelled || !countryRef.current || !cityRef.current) return;
      const g = (window as any).google;
      const region = countryRegion(city.country);
      const countryMap = new g.maps.Map(countryRef.current, { zoom: region.zoom, center: { lat: region.lat, lng: region.lng }, mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
      const cityMap = new g.maps.Map(cityRef.current, { zoom: 11, center: { lat: Number(city.lat), lng: Number(city.lng) }, mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
      const response = await fetch(GEOJSON_URL);
      if (!response.ok || cancelled) return;
      const geojson = await response.json();
      countryMap.data.addGeoJson(geojson);
      const selected = countryKey(city.country);
      countryMap.data.setStyle((feature: any) => {
        const value = countryKey(feature.getProperty("ADMIN") || feature.getProperty("NAME") || feature.getProperty("name"));
        const match = value === selected;
        return { fillColor: match ? "#dc2626" : "#cbd5e1", fillOpacity: match ? 0.52 : 0.04, strokeColor: match ? "#b91c1c" : "#94a3b8", strokeOpacity: match ? 1 : 0.2, strokeWeight: match ? 2 : 0.5 };
      });
      new g.maps.Marker({ map: countryMap, position: { lat: Number(city.lat), lng: Number(city.lng) }, title: city.name, label: { text: "●", color: "#b91c1c" } });
      new g.maps.Marker({ map: cityMap, position: { lat: Number(city.lat), lng: Number(city.lng) }, title: city.name });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [city]);
  if (!hasMapsKey) return <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">Mapa no disponible.</div>;
  return <div className="grid gap-4 sm:grid-cols-2"><div className="h-64 overflow-hidden rounded-2xl border border-border" ref={countryRef} /><div className="h-64 overflow-hidden rounded-2xl border border-border" ref={cityRef} /></div>;
}

export function WorldCityDialog({
  cityId,
  publicMode,
  open,
  onOpenChange,
  onOpenCity,
  onOpenTrip,
}: WorldCityDialogProps) {
  const { data: city, isLoading } = useQuery({
    queryKey: ["world-city-detail", cityId, publicMode],
    enabled: open,
    queryFn: async () => {
      let query = supabase.from("cities").select("*").eq("id", cityId);
      if (publicMode) query = query.eq("visibility", "public");
      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const { data: cover } = useQuery({
    queryKey: ["world-city-cover", cityId],
    enabled: open && !!city,
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("storage_path,is_cover,is_favorite,created_at")
        .eq("city_id", cityId)
        .order("is_cover", { ascending: false })
        .order("is_favorite", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data as any;
    },
  });

  const { data: trips = [] } = useQuery({
    queryKey: ["world-city-trips", cityId, publicMode],
    enabled: open,
    queryFn: async () => {
      const { data: links } = await supabase.from("trip_cities").select("trip_id").eq("city_id", cityId);
      const ids = (links ?? []).map((link) => link.trip_id).filter(Boolean);
      if (!ids.length) return [];
      let query = supabase.from("trips").select("id,name,start_date,description,visibility").in("id", ids);
      if (publicMode) query = query.eq("visibility", "public");
      const { data, error } = await query.order("start_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-3xl">
            <MapPin className="h-6 w-6 text-primary" />
            {city?.name ?? "Ciudad"}
          </DialogTitle>
        </DialogHeader>
        {isLoading && <p className="py-10 text-center text-muted-foreground">Cargando ciudad…</p>}
        {!isLoading && !city && <p className="py-10 text-center text-muted-foreground">Esta ciudad no está disponible.</p>}
        {city && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{city.country}</p>
              <button type="button" onClick={onOpenCity} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium hover:bg-secondary">
                Abrir ficha de ciudad <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.95fr)] lg:items-start">
              <div>
                <div className="overflow-hidden rounded-2xl border border-border bg-secondary">
                  <div className="aspect-[16/7]">
                    {cover?.storage_path ? <HeicImage storagePath={cover.storage_path} alt={city.name} className="h-full w-full object-cover" /> : city.cover_url ? <img src={city.cover_url} alt={city.name} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-muted-foreground">Sin fotografía de portada</div>}
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-foreground/75">{city.description || "No hay una descripción registrada para esta ciudad."}</p>
              </div>
              {city.lat != null && city.lng != null && <CityMaps city={city} />}
            </div>
            {trips.length > 0 && (
              <section>
                <h3 className="mb-3 font-display text-xl font-semibold">Viajes de esta ciudad</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {trips.map((trip: any) => <button key={trip.id} type="button" onClick={() => onOpenTrip(trip.id)} className="rounded-xl border border-border bg-card p-3 text-left hover:bg-secondary"><span className="flex items-center gap-2 font-medium"><Navigation className="h-4 w-4 text-primary" />{trip.name}</span>{trip.start_date && <span className="mt-1 block text-xs text-muted-foreground">{new Date(trip.start_date).getFullYear()}</span>}</button>)}
                </div>
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
