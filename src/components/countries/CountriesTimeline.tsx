import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, MapPin, Plane } from "lucide-react";
import { HeicImage } from "@/components/HeicImage";
import { supabase } from "@/integrations/supabase/client";
import { useCityCovers, useTripCovers } from "@/lib/covers";
import { compareTimelineEntries, formatTimelineDate } from "@/lib/country-timeline";

export type CountriesTimelineTrip = {
  id: string;
  name: string;
  countries: string[];
  start_date: string | null;
  cover_url: string | null;
  copied_from_trip_id: string | null;
};

export type CountriesTimelineCity = {
  id: string;
  name: string;
  country: string;
  cover_url: string | null;
  copied_from_city_id: string | null;
};

type TimelineKind = "trips" | "cities";

type TimelineEntry = {
  id: string;
  kind: TimelineKind;
  name: string;
  location: string;
  date: string | null;
  coverUrl: string | null;
};

export function CountriesTimeline({
  trips,
  cities,
  publicMode,
}: {
  trips: CountriesTimelineTrip[];
  cities: CountriesTimelineCity[];
  publicMode: boolean;
}) {
  const [kind, setKind] = useState<TimelineKind>("trips");
  const { data: tripCovers } = useTripCovers(kind === "trips" ? trips : undefined);
  const { data: cityCovers } = useCityCovers(kind === "cities" ? cities : undefined);
  const cityIdsKey = useMemo(() => cities.map((city) => city.id).sort().join(","), [cities]);
  const { data: cityVisitDates, isLoading: cityDatesLoading } = useQuery({
    queryKey: ["countries-timeline-city-visits", cityIdsKey],
    enabled: kind === "cities" && cities.length > 0,
    queryFn: async () => {
      const result: Record<string, string | null> = {};
      for (let offset = 0; offset < cities.length; offset += 200) {
        const { data, error } = await supabase.rpc("city_first_visits", {
          _city_ids: cities.slice(offset, offset + 200).map((city) => city.id),
        });
        if (error) throw error;
        for (const row of data ?? []) result[row.city_id] = row.start_date ?? null;
      }
      return result;
    },
  });

  const entries = useMemo<TimelineEntry[]>(() => {
    if (kind === "trips") {
      return trips
        .map((trip) => ({
          id: trip.id,
          kind: "trips" as const,
          name: trip.name,
          location: trip.countries.filter(Boolean).join(" · ") || "Sin país",
          date: trip.start_date,
          coverUrl: trip.cover_url,
        }))
        .sort(compareTimelineEntries);
    }

    return cities
      .map((city) => ({
        id: city.id,
        kind: "cities" as const,
        name: city.name,
        location: city.country || "Sin país",
        date: cityVisitDates?.[city.id] ?? null,
        coverUrl: city.cover_url,
      }))
      .sort(compareTimelineEntries);
  }, [cities, cityVisitDates, kind, trips]);

  const loadingDates = kind === "cities" && cityDatesLoading;

  return (
    <section aria-label="Línea de tiempo" className="rounded-2xl border border-border bg-card shadow-soft">
      <header className="flex flex-col gap-4 border-b border-border/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Tu recorrido</p>
          <h2 className="mt-1 font-display text-xl font-semibold">Línea de tiempo</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {entries.length} {kind === "trips" ? "viajes" : "ciudades"}, de la más antigua a la más reciente
          </p>
        </div>
        <div className="inline-flex w-fit shrink-0 rounded-lg border border-input bg-secondary/40 p-1" aria-label="Contenido de la línea de tiempo">
          <button
            type="button"
            aria-pressed={kind === "trips"}
            onClick={() => setKind("trips")}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
              kind === "trips" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Plane className="h-4 w-4" /> Viajes
          </button>
          <button
            type="button"
            aria-pressed={kind === "cities"}
            onClick={() => setKind("cities")}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
              kind === "cities" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MapPin className="h-4 w-4" /> Ciudades
          </button>
        </div>
      </header>

      {loadingDates ? (
        <p className="p-10 text-center text-sm text-muted-foreground" role="status">Cargando fechas de visita…</p>
      ) : entries.length === 0 ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          No hay {kind === "trips" ? "viajes" : "ciudades"} para mostrar.
        </p>
      ) : (
        <ol className="relative mx-auto max-w-5xl px-4 py-8 before:absolute before:bottom-8 before:left-9 before:top-8 before:w-px before:bg-border md:px-8 md:before:left-1/2">
          {entries.map((entry, index) => {
            const coverPath = entry.kind === "trips" ? tripCovers?.[entry.id] : cityCovers?.[entry.id];
            return (
              <li
                key={`${entry.kind}-${entry.id}`}
                className="relative pb-8 pl-12 last:pb-0 md:grid md:grid-cols-2 md:gap-20 md:pl-0"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-[13px] top-6 h-4 w-4 rounded-full border-4 border-card bg-primary shadow-sm md:left-1/2 md:-translate-x-1/2"
                />
                <TimelineCard
                  entry={entry}
                  coverPath={coverPath}
                  publicMode={publicMode}
                  className={index % 2 === 0 ? "md:col-start-1" : "md:col-start-2"}
                />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function TimelineCard({
  entry,
  coverPath,
  publicMode,
  className,
}: {
  entry: TimelineEntry;
  coverPath?: string;
  publicMode: boolean;
  className: string;
}) {
  const label = `Abrir ${entry.kind === "trips" ? "el viaje" : "la ciudad"} ${entry.name}`;
  const content = (
    <>
      <div className="relative aspect-[16/9] overflow-hidden bg-secondary">
        {entry.coverUrl ? (
          <img
            src={entry.coverUrl}
            alt={`Portada de ${entry.name}`}
            width={640}
            height={360}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : coverPath ? (
          <HeicImage
            storagePath={coverPath}
            alt={`Portada de ${entry.name}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-primary/60">
            {entry.kind === "trips" ? <Plane className="h-12 w-12" /> : <MapPin className="h-12 w-12" />}
          </div>
        )}
      </div>
      <div className="p-4">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
          {entry.kind === "trips" ? "Viaje" : "Ciudad"}
        </p>
        <h3 className="mt-1 font-display text-lg font-semibold leading-tight">{entry.name}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{entry.location}</p>
        <p className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-foreground/80">
          <CalendarDays className="h-4 w-4 text-primary" />
          {formatTimelineDate(entry.date)}
        </p>
      </div>
    </>
  );
  const cardClass = `group block overflow-hidden rounded-xl border border-border bg-background shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-warm ${className}`;

  if (entry.kind === "trips") {
    return publicMode ? (
      <Link to="/explore/trips/$id" params={{ id: entry.id }} aria-label={label} className={cardClass}>
        {content}
      </Link>
    ) : (
      <Link to="/trips/$id" params={{ id: entry.id }} aria-label={label} className={cardClass}>
        {content}
      </Link>
    );
  }

  return publicMode ? (
    <Link
      to="/explore/cities/$id"
      params={{ id: entry.id }}
      search={{ placeId: undefined }}
      aria-label={label}
      className={cardClass}
    >
      {content}
    </Link>
  ) : (
    <Link
      to="/cities/$id"
      params={{ id: entry.id }}
      search={{ tab: "places", newPlace: false, aiRoute: false }}
      aria-label={label}
      className={cardClass}
    >
      {content}
    </Link>
  );
}
