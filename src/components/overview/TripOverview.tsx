import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import { PointsMap, type MapPoint } from "@/components/overview/PointsMap";
import { TopInstagram } from "@/components/overview/TopInstagram";
import { PrintPdfButton } from "@/components/overview/PrintPdfButton";
import { BackButton } from "@/components/BackButton";
import { CopyPublicButton } from "@/components/CopyPublicButton";
import { resolveCopiedIds } from "@/lib/copied-media";
import { countryFlagUrl } from "@/lib/country-flags";
import { Calendar, Clock, Coins, Languages, MapPin, Plane, Sun, Wallet } from "lucide-react";

const STATUS_LABEL: Record<string, string> = { planned: "Planificado", ongoing: "En curso", finished: "Finalizado" };

function Box({ label, value, icon }: { label: string; value: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
      <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground">{icon}{label}</p>
      <p className="mt-1 font-display text-lg font-semibold">{value ?? "—"}</p>
    </div>
  );
}

export function TripOverview({ tripId, publicMode = false }: { tripId: string; publicMode?: boolean }) {
  const { data: trip, isLoading } = useQuery({
    queryKey: ["overview-trip", tripId, publicMode],
    queryFn: async () => {
      let q = supabase.from("trips").select("id,name,countries,start_date,end_date,status,description,budget,tags,cover_url,km_avion,veces_visitado,relevance,visibility,copied_from_trip_id").eq("id", tripId);
      if (publicMode) q = q.eq("visibility", "public");
      return (await q.maybeSingle()).data;
    },
  });

  const { data: cover } = useQuery({
    queryKey: ["overview-trip-cover", tripId, (trip as any)?.copied_from_trip_id],
    enabled: Boolean(trip),
    queryFn: async () =>
      (await supabase.from("photos").select("storage_path").in("trip_id", await resolveCopiedIds("trips", tripId, "copied_from_trip_id")).eq("is_favorite", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data,
  });

  const { data: cities } = useQuery({
    queryKey: ["overview-trip-cities", tripId],
    queryFn: async () => {
      const { data } = await supabase
        .from("trip_cities")
        .select("position, cities(id,name,country,description,cover_url,relevance,visibility,copied_from_city_id,lat,lng)")
        .eq("trip_id", tripId)
        .order("position");
      return (data ?? []).map((r: any) => r.cities).filter(Boolean);
    },
  });

  const cityIds = (cities ?? []).map((city: any) => city.id).filter(Boolean);
  const cityPhotoIds = [...new Set([
    ...cityIds,
    ...(cities ?? []).map((city: any) => city.copied_from_city_id).filter(Boolean),
  ])];
  const { data: cityCovers } = useQuery({
    queryKey: ["overview-trip-city-covers", tripId, cityPhotoIds],
    enabled: cityPhotoIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("photos")
        .select("city_id, storage_path, created_at")
        .in("city_id", cityPhotoIds)
        .eq("is_cover", true)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Array<{ city_id: string | null; storage_path: string; created_at: string }>;
    },
  });

  const cityCoverById = new Map<string, { storage_path: string }>();
  for (const city of cities ?? []) {
    const cover = (cityCovers ?? []).find((photo) =>
      photo.city_id === city.id || photo.city_id === (city as any).copied_from_city_id,
    );
    if (cover) cityCoverById.set(city.id, cover);
  }

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!trip) return <p className="text-muted-foreground">Este viaje no está disponible.</p>;

  const points: MapPoint[] = (cities ?? [])
    .filter((c: any) => c.lat != null && c.lng != null)
    .map((c: any) => ({ id: c.id, name: c.name, lat: Number(c.lat), lng: Number(c.lng) }));

  const cityHref = (id: string) =>
    publicMode
      ? { to: "/explore/cities/$id" as const, params: { id }, search: { placeId: undefined } }
      : { to: "/city-overview/$id" as const, params: { id } };

  const visibleCountries = (trip.countries ?? []).map((country: string) => String(country).trim()).filter(Boolean);

  return (
    <div className="space-y-10">
      {publicMode ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <BackButton className="border-primary text-primary hover:bg-primary/10" />
            <div className="flex flex-wrap items-center justify-end gap-3">
              <CopyPublicButton kind="trip" id={tripId} />
              <PrintPdfButton title={`Viaje ${trip.name}`} />
            </div>
          </div>
          {/* Cabecera igual que la de la ficha de viaje: portada con degradado,
              estado, título y países sobre la imagen. */}
          <div data-pdf-avoid-break="cover" className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
            <div className="relative aspect-[21/9] bg-gradient-to-br from-secondary to-clay">
              {cover?.storage_path ? (
                <HeicImage storagePath={cover.storage_path} alt={trip.name} className="h-full w-full object-cover" />
              ) : trip.cover_url ? (
                <img src={trip.cover_url} alt={trip.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-primary"><Plane className="h-16 w-16" /></div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
              <div className="absolute bottom-0 left-0 p-8">
                <span className="rounded-full bg-cream/90 px-3 py-1 text-xs font-medium text-ink">{STATUS_LABEL[trip.status] ?? trip.status}</span>
                <h1 className="mt-3 max-w-full break-words font-display text-xl font-bold leading-tight text-cream sm:text-2xl md:text-3xl">{trip.name}</h1>
                {visibleCountries.length > 0 && (
                  <p className="mt-2 flex items-center gap-1.5 text-cream/90"><MapPin className="h-4 w-4" />{visibleCountries.join(" · ")}</p>
                )}
              </div>
            </div>
            {(trip.start_date || trip.end_date || Number(trip.budget) > 0 || (trip.tags?.length ?? 0) > 0) && (
              <div className="grid gap-6 p-8 md:grid-cols-3">
                {(trip.start_date || trip.end_date) && (
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Fechas</p>
                    <p className="mt-1 flex items-center gap-1.5 font-medium">
                      <Calendar className="h-4 w-4" />
                      {[trip.start_date, trip.end_date].filter(Boolean).map((date) => new Date(date as string).toLocaleDateString()).join(" → ")}
                    </p>
                  </div>
                )}
                {Number(trip.budget) > 0 && (
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Presupuesto</p>
                    <p className="mt-1 flex items-center gap-1.5 font-medium"><Wallet className="h-4 w-4" />{trip.budget} €</p>
                  </div>
                )}
                {(trip.tags?.length ?? 0) > 0 && (
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">Etiquetas</p>
                    <p className="mt-1 font-medium">{trip.tags.join(", ")}</p>
                  </div>
                )}
              </div>
            )}
            {trip.description && (
              <div className="border-t border-border px-8 py-6">
                <p className="leading-relaxed text-foreground/90">{trip.description}</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-primary">Lo principal</p>
              <h1 className="mt-2 font-display text-4xl font-bold">{trip.name}</h1>
              {trip.countries?.length > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-muted-foreground"><MapPin className="h-4 w-4" />{trip.countries.join(" · ")}</p>
              )}
            </div>
            <PrintPdfButton title={`Viaje ${trip.name}`} />
          </div>

          <div data-pdf-avoid-break="cover" className="overflow-hidden rounded-3xl border border-border bg-secondary">
            <div className="aspect-[21/9]">
              {cover?.storage_path ? (
                <HeicImage storagePath={cover.storage_path} alt={trip.name} className="h-full w-full object-cover" />
              ) : trip.cover_url ? (
                <img src={trip.cover_url} alt={trip.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-primary"><Plane className="h-12 w-12" /></div>
              )}
            </div>
          </div>
        </>
      )}

      <section>
        <h2 className="mb-4 font-display text-2xl font-semibold">Itinerario en el mapa</h2>
        <PointsMap
          points={points}
          onPointClick={(p) => {
            const base = publicMode ? "/explore/city-overview/" : "/city-overview/";
            window.location.href = `${base}${p.id}`;
          }}
          className="h-96 w-full rounded-2xl border border-border"
        />
      </section>

      {!publicMode && trip.description && (
        <section>
          {/* <h2 className="mb-3 font-display text-2xl font-semibold">Descripción</h2>  */}
          <p className="max-w-3xl leading-relaxed text-foreground/85">{trip.description}</p>
        </section>
      )}

        <section> 
      {/*  <h2 className="mb-4 font-display text-2xl font-semibold">Datos del viaje</h2> */}
       <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"> 
       {/*   <Box label="Estado" value={STATUS_LABEL[trip.status] ?? trip.status} /> */}
       {/*   <Box label="Fechas" icon={<Calendar className="h-3.5 w-3.5" />} value={`${trip.start_date ? new Date(trip.start_date).toLocaleDateString() : "—"}${trip.end_date ? ` → ${new Date(trip.end_date).toLocaleDateString()}` : ""}`} /> */}
       {/*   <Box label="Presupuesto" icon={<Wallet className="h-3.5 w-3.5" />} value={trip.budget ? `${trip.budget} €` : "—"} /> */}
       {/*   <Box label="Ciudades" value={(cities ?? []).length} /> */}
        {/*  <Box label="Veces visitado" value={trip.veces_visitado ?? "—"} /> */}
       {/*   <Box label="Km en avión" value={trip.km_avion ? `${trip.km_avion} km` : "—"} /> */}
       {/*   <Box label="Etiquetas" value={trip.tags?.length ? trip.tags.join(", ") : "—"} /> */}
          <Box
            label="Países"
            value={
              publicMode && visibleCountries.length > 0 ? (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {visibleCountries.map((country: string) => {
                    const flag = countryFlagUrl(country);
                    return (
                      <Link
                        key={country}
                        to="/explore/countries/$country"
                        params={{ country }}
                        search={{ view: "table", countryTab: "cities" }}
                        className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                      >
                        {flag && (
                          <img
                            src={flag}
                            alt={`Bandera de ${country}`}
                            title={country}
                            className="h-4 w-6 shrink-0 self-center rounded-sm object-cover shadow-sm"
                            loading="lazy"
                          />
                        )}
                        {country}
                      </Link>
                    );
                  })}
                </span>
              ) : trip.countries?.length ? (
                trip.countries.join(", ")
              ) : (
                "—"
              )
            }
          />
        </div> 
      </section> 

      {(cities ?? []).length > 0 && (
        <section>
          <h2 className="mb-4 font-display text-2xl font-semibold">Ciudades del viaje</h2>
           <div data-pdf-city-grid className="grid gap-5 md:grid-cols-2">
            {(cities ?? []).map((c: any, i: number) => (
               <div key={c.id} data-pdf-city-card data-pdf-avoid-break="city" className={`min-w-0 ${c.description ? "grid gap-3 md:grid-cols-[minmax(0,1.35fr)_minmax(12rem,0.85fr)] md:items-center" : ""}`}>
              <Link {...cityHref(c.id)} className="relative block min-h-64 overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm">
                {cityCoverById.get(c.id)?.storage_path ? (
                  <HeicImage storagePath={cityCoverById.get(c.id)!.storage_path} alt={c.name} className="absolute inset-0 h-full w-full object-cover" />
                ) : c.cover_url ? (
                  <img src={c.cover_url} alt={c.name} className="absolute inset-0 h-full w-full object-cover" />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20" />
                <div className="relative flex min-h-64 flex-col justify-end p-5 text-white">
                <p className="text-xs uppercase tracking-wider text-white/80">Parada {i + 1}</p>
                <h3 className="mt-1 font-display text-xl font-semibold drop-shadow-sm">{c.name}</h3>
                <p className="mt-0.5 flex items-center gap-1 text-sm text-white/90"><MapPin className="h-3.5 w-3.5" />{c.country}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-white/85">
                  {c.best_season && <span className="flex items-center gap-1"><Sun className="h-3 w-3" />{c.best_season}</span>}
                  {c.currency && <span className="flex items-center gap-1"><Coins className="h-3 w-3" />{c.currency}</span>}
                  {c.language && <span className="flex items-center gap-1"><Languages className="h-3 w-3" />{c.language}</span>}
                  {c.recommended_days && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{c.recommended_days} días</span>}
                </div>
                </div>
              </Link>
              {c.description && <p className="px-1 text-sm leading-relaxed text-foreground/80 md:px-0">{c.description}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <TopInstagram tripId={tripId} />
    </div>
  );
}
