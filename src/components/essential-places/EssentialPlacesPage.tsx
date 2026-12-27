import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  PLACE_CATEGORIES,
  normalizePlaceCategory,
  type PlaceCategory,
} from "@/lib/place-categories";
import { HeicImage } from "@/components/HeicImage";
import { PublicEngagement } from "@/components/PublicEngagement";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { PointsMap, type MapPoint } from "@/components/overview/PointsMap";
import { norm } from "@/lib/profile-stats";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Camera,
  Footprints,
  Plane,
  TrainFront,
  CheckCircle2,
  Eye,
  ExternalLink,
  Landmark,
  MapPin,
  MoonStar,
  Search,
  Sparkles,
  Store,
  Trees,
  Umbrella,
} from "lucide-react";

type EssentialPlacesPageProps = {
  publicMode: boolean;
  initialPlaceId?: string;
  initialCityId?: string;
  initialSiteType?: "place" | "restaurant" | "hotel";
  /** Categoría inicial del filtro (p. ej. desde Colecciones de la portada). */
  initialCategory?: string;
  /** Check «Solo imprescindibles» inicial; por defecto marcado. */
  initialEssentialOnly?: boolean;
  onInitialClose?: () => void;
};
type City = { id: string; name: string; country: string; lat: number | null; lng: number | null };
type Trip = {
  id: string;
  name: string;
  description: string | null;
  start_date: string | null;
  visibility: string;
  user_id: string;
};
type Media = {
  kind: "photo" | "instagram";
  id: string;
  url?: string | null;
  storage_path?: string | null;
  caption: string | null;
  is_favorite: boolean;
  created_at: string;
};
export type PlaceCard = {
  place: any;
  city: City;
  trips: Trip[];
  media: Media | null;
  mediaItems: Media[];
  year: number | null;
};

const bgRotations = ["-rotate-2", "rotate-1", "-rotate-1", "rotate-2"];

/** Categoría efectiva de un lugar, con equivalencia de valores antiguos. */
function effectiveCategory(place: any): PlaceCategory {
  return (
    normalizePlaceCategory(place?.categoria) ??
    normalizePlaceCategory(place?.category) ??
    "Otro"
  );
}

function mediaIsFavorite(media: any, favoriteKeys: Set<string>) {
  return Boolean(media?.is_favorite) || favoriteKeys.has(`${media?.kind}:${media?.id}`);
}

function chooseMedia(
  placeIds: string[],
  photosByPlace: Map<string, any[]>,
  embedsByPlace: Map<string, any[]>,
  favoriteKeys: Set<string>,
): Media | null {
  const sortMedia = (candidates: Media[]) =>
    candidates.sort(
      (a, b) =>
        Number(mediaIsFavorite(b, favoriteKeys)) - Number(mediaIsFavorite(a, favoriteKeys)) ||
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  const photoCandidates = sortMedia(
    placeIds
      .flatMap((id) => photosByPlace.get(id) ?? [])
      .map((p) => ({ ...p, kind: "photo" as const })),
  );
  if (photoCandidates[0]) return photoCandidates[0];
  return (
    sortMedia(
      placeIds
        .flatMap((id) => embedsByPlace.get(id) ?? [])
        .map((p) => ({ ...p, kind: "instagram" as const })),
    )[0] ?? null
  );
}

function chooseMediaItems(
  placeIds: string[],
  photosByPlace: Map<string, any[]>,
  embedsByPlace: Map<string, any[]>,
  favoriteKeys: Set<string>,
): Media[] {
  const sort = (items: Media[]) =>
    items.sort(
      (a, b) =>
        Number(mediaIsFavorite(b, favoriteKeys)) - Number(mediaIsFavorite(a, favoriteKeys)) ||
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  const photos = sort(
    placeIds
      .flatMap((id) => photosByPlace.get(id) ?? [])
      .map((p) => ({ ...p, kind: "photo" as const })),
  );
  const posts = sort(
    placeIds
      .flatMap((id) => embedsByPlace.get(id) ?? [])
      .map((p) => ({ ...p, kind: "instagram" as const })),
  );
  return [...photos, ...posts];
}

/**
 * Resolves all copied-place ancestors in batches. The old implementation made
 * one request per place and per ancestor, which became an N+1 request pattern.
 */
async function resolveCopiedPlaceIdsBatch(placeIds: string[]) {
  const uniqueIds = [...new Set(placeIds)];
  const parentById = new Map<string, string | null>();
  let frontier = uniqueIds;

  for (let depth = 0; frontier.length && depth < 12; depth += 1) {
    const rows: Array<{ id: string; copied_from_place_id: string | null }> = [];
    for (let offset = 0; offset < frontier.length; offset += 200) {
      const batch = frontier.slice(offset, offset + 200);
      const { data, error } = await (supabase.from("places") as any)
        .select("id,copied_from_place_id")
        .in("id", batch);
      if (error) throw error;
      rows.push(...((data ?? []) as Array<{ id: string; copied_from_place_id: string | null }>));
    }

    const next = new Set<string>();
    for (const row of rows) {
      parentById.set(row.id, row.copied_from_place_id ?? null);
      if (row.copied_from_place_id && !parentById.has(row.copied_from_place_id)) {
        next.add(row.copied_from_place_id);
      }
    }
    frontier = [...next];
  }

  return new Map(
    uniqueIds.map((placeId) => {
      const ancestors: string[] = [];
      const visited = new Set<string>();
      let current: string | null = placeId;
      while (current && !visited.has(current) && ancestors.length < 12) {
        visited.add(current);
        ancestors.push(current);
        current = parentById.get(current) ?? null;
      }
      return [placeId, ancestors] as const;
    }),
  );
}

export function EssentialPlacesPage({
  publicMode,
  initialPlaceId,
  initialCityId,
  initialSiteType = "place",
  initialCategory,
  initialEssentialOnly,
  onInitialClose,
}: EssentialPlacesPageProps) {
  const [selected, setSelected] = useState<PlaceCard | null>(null);
  const [text, setText] = useState("");
  const [country] = useState("all");
  const [cityId] = useState("all");
  const [tripId] = useState("all");
  const [year] = useState("all");
  const [sort, setSort] = useState("country");
  const [category, setCategory] = useState<string>(
    () => normalizePlaceCategory(initialCategory) ?? "all",
  );
  const [essentialOnly, setEssentialOnly] = useState(initialEssentialOnly ?? true);

  const { data: userId } = useQuery({
    queryKey: ["essential-places-user"],
    enabled: !publicMode,
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "essential-places",
      publicMode,
      userId,
      initialPlaceId,
      initialCityId,
      initialSiteType,
      // Sin lugar enfocado, el check decide si se traen solo imprescindibles
      // o todos los lugares; con lugar enfocado la lista no se muestra.
      initialPlaceId ? true : essentialOnly,
    ],
    enabled: publicMode || userId !== undefined,
    queryFn: async (): Promise<PlaceCard[]> => {
      let cityQuery = supabase.from("cities").select("id,name,country,lat,lng");
      if (publicMode) cityQuery = cityQuery.eq("visibility", "public");
      else if (userId) cityQuery = cityQuery.eq("user_id", userId);
      else return [];
      if (initialCityId) cityQuery = cityQuery.eq("id", initialCityId);
      const { data: cities, error: cityError } = await cityQuery.order("name");
      if (cityError) throw cityError;
      const cityRows = (cities ?? []) as City[];
      if (!cityRows.length) return [];
      const cityIds = cityRows.map((c) => c.id);

      const siteTable =
        initialSiteType === "place"
          ? "places"
          : initialSiteType === "restaurant"
            ? "restaurants"
            : "hotels";
      const siteColumns =
        initialSiteType === "place"
          ? "id,name,description,address,city_id,trip_id,lat,lng,category,categoria,cover_url,relevance,rating,visited,visibility,google_rating,google_maps_url,phone,website,motivo_visita,duracion_estimada_min,coste_estimado,horario_visita,prioridad,copied_from_place_id"
          : initialSiteType === "restaurant"
            ? "id,name,description,address,city_id,trip_id,lat,lng,relevance,rating,visited,visibility,google_rating,google_maps_url,phone,website,motivo_visita,coste_estimado,horario,notes,cuisine,price_level"
            : "id,name,address,city_id,trip_id,lat,lng,relevance,rating,visited,visibility,google_rating,google_maps_url,phone,website,notes,price,numero_noches,check_in,check_out,booking_url";
      const makePlaceQuery = () => {
        let query = (supabase.from(siteTable) as any).select(siteColumns).in("city_id", cityIds);
        if (initialSiteType === "place" && (essentialOnly || initialPlaceId)) {
          query = query.eq("relevance", "imprescindible").eq("rating", 5);
        }
        if (initialPlaceId) query = query.eq("id", initialPlaceId);
        if (publicMode) query = query.eq("visibility", "public");
        else if (userId) query = query.eq("user_id", userId);
        return query;
      };
      // Paginado: sin el check pueden ser miles de lugares y la API
      // devuelve como máximo 1000 filas por petición.
      let placeRows: any[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: page, error: placeError } = await makePlaceQuery()
          .order("name")
          .order("id")
          .range(offset, offset + 999);
        if (placeError) throw placeError;
        placeRows = [...placeRows, ...(page ?? [])];
        if (!page || page.length < 1000) break;
      }
      if (initialPlaceId && !placeRows.some((place: any) => place.id === initialPlaceId)) {
        let focusedQuery = (supabase.from(siteTable) as any)
          .select(siteColumns)
          .eq("id", initialPlaceId)
          .in("city_id", cityIds);
        if (publicMode) focusedQuery = focusedQuery.eq("visibility", "public");
        else if (userId) focusedQuery = focusedQuery.eq("user_id", userId);
        const { data: focusedPlace, error: focusedError } = await focusedQuery.maybeSingle();
        if (focusedError) throw focusedError;
        if (focusedPlace) placeRows = [...placeRows, focusedPlace];
      }
      if (!placeRows.length) return [];
      const placeIds = placeRows.map((p: any) => p.id);
      const placeAncestors: Map<string, string[]> =
        initialSiteType === "place"
          ? await resolveCopiedPlaceIdsBatch(placeIds)
          : new Map<string, string[]>(placeIds.map((placeId: string) => [placeId, [placeId]]));
      const mediaPlaceIds = new Set<string>([...placeAncestors.values()].flat());

      const links: any[] = [];
      for (let offset = 0; offset < cityIds.length; offset += 100) {
        const chunk = cityIds.slice(offset, offset + 100);
        for (let pageOffset = 0; ; pageOffset += 1000) {
          const { data: page, error: linksError } = await supabase
            .from("trip_cities")
            .select("trip_id,city_id")
            .in("city_id", chunk)
            .range(pageOffset, pageOffset + 999);
          if (linksError) throw linksError;
          links.push(...(page ?? []));
          if (!page || page.length < 1000) break;
        }
      }
      const directTripIds = placeRows.map((place: any) => place.trip_id).filter(Boolean);
      const tripIds = [
        ...new Set([...links.map((l: any) => l.trip_id).filter(Boolean), ...directTripIds]),
      ];
      let trips: Trip[] = [];
      if (tripIds.length) {
        let tripQuery = supabase
          .from("trips")
          .select("id,name,description,start_date,visibility,user_id")
          .in("id", tripIds);
        if (publicMode) tripQuery = tripQuery.eq("visibility", "public");
        else if (userId) tripQuery = tripQuery.eq("user_id", userId);
        const { data: tripRows, error: tripError } = await tripQuery.order("start_date", {
          ascending: true,
        });
        if (tripError) throw tripError;
        trips = (tripRows ?? []) as Trip[];
      }

      // En tandas: con todos los lugares, los ids no caben en una sola
      // petición ni las filas en una sola página.
      const fetchMedia = async (table: "photos" | "instagram_embeds", columns: string) => {
        const rows: any[] = [];
        const ids = [...mediaPlaceIds];
        for (let offset = 0; offset < ids.length; offset += 150) {
          const chunk = ids.slice(offset, offset + 150);
          for (let pageOffset = 0; ; pageOffset += 1000) {
            let query = (supabase.from(table) as any)
              .select(columns)
              .eq("site_type", initialSiteType)
              .in("site_id", chunk);
            if (publicMode) query = query.eq("visibility", "public");
            const { data: page, error: mediaError } = await query.range(
              pageOffset,
              pageOffset + 999,
            );
            if (mediaError) throw mediaError;
            rows.push(...(page ?? []));
            if (!page || page.length < 1000) break;
          }
        }
        return rows;
      };
      const [photos, embeds] = await Promise.all([
        fetchMedia("photos", "id,storage_path,caption,is_favorite,created_at,site_id"),
        fetchMedia("instagram_embeds", "id,url,caption,is_favorite,created_at,site_id"),
      ]);

      const photosByPlace = new Map<string, any[]>();
      for (const photo of photos) {
        if (!photo.site_id) continue;
        const items = photosByPlace.get(photo.site_id) ?? [];
        items.push(photo);
        photosByPlace.set(photo.site_id, items);
      }
      const embedsByPlace = new Map<string, any[]>();
      for (const embed of embeds) {
        if (!embed.site_id) continue;
        const items = embedsByPlace.get(embed.site_id) ?? [];
        items.push(embed);
        embedsByPlace.set(embed.site_id, items);
      }

      let favoriteKeys = new Set<string>();
      if (userId) {
        const { data: favorites } = await supabase
          .from("user_favorites")
          .select("target_type,target_id")
          .eq("user_id", userId);
        favoriteKeys = new Set(
          (favorites ?? []).map((f: any) => `${f.target_type}:${f.target_id}`),
        );
      }
      const cityMap = new Map(cityRows.map((c) => [c.id, c]));
      const tripMap = new Map(trips.map((t) => [t.id, t]));
      const linksByCity = new Map<string, string[]>();
      for (const link of links) {
        if (!tripMap.has((link as any).trip_id)) continue;
        const list = linksByCity.get((link as any).city_id) ?? [];
        list.push((link as any).trip_id);
        linksByCity.set((link as any).city_id, list);
      }
      return placeRows.map((place: any) => {
        const city = cityMap.get(place.city_id) ?? cityRows[0];
        const associatedTrips = (linksByCity.get(city.id) ?? [])
          .map((id) => tripMap.get(id))
          .filter(Boolean) as Trip[];
        const directTrip = place.trip_id ? tripMap.get(place.trip_id) : undefined;
        if (directTrip && !associatedTrips.some((t) => t.id === directTrip.id))
          associatedTrips.push(directTrip);
        associatedTrips.sort((a, b) =>
          (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"),
        );
        const firstYear = associatedTrips
          .map((t) => Number(t.start_date?.slice(0, 4)))
          .find((n) => Number.isFinite(n));
        const mediaItems = chooseMediaItems(
          placeAncestors.get(place.id) ?? [place.id],
          photosByPlace,
          embedsByPlace,
          favoriteKeys,
        );
        return {
          place: {
            ...place,
            description: place.description ?? place.notes ?? null,
            site_type: initialSiteType,
          },
          city,
          trips: associatedTrips,
          media: chooseMedia(
            placeAncestors.get(place.id) ?? [place.id],
            photosByPlace,
            embedsByPlace,
            favoriteKeys,
          ),
          mediaItems,
          year: firstYear ?? null,
        };
      });
    },
  });

  const allCards = data ?? [];
  const directCard = initialPlaceId
    ? (allCards.find((card) => card.place.id === initialPlaceId) ?? null)
    : null;
  useEffect(() => {
    if (!initialPlaceId || !allCards.length) return;
    const focused = allCards.find((card) => card.place.id === initialPlaceId);
    if (focused) setSelected(focused);
  }, [initialPlaceId, allCards]);
  const countries = useMemo(
    () => [...new Set(allCards.map((c) => c.city.country))].sort(),
    [allCards],
  );
  const cities = useMemo(
    () =>
      [...new Map(allCards.map((c) => [c.city.id, c.city])).values()].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [allCards],
  );
  const trips = useMemo(
    () =>
      [...new Map(allCards.flatMap((c) => c.trips).map((t) => [t.id, t])).values()].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [allCards],
  );
  const years = useMemo(
    () =>
      [...new Set(allCards.map((c) => c.year).filter(Boolean) as number[])].sort((a, b) => b - a),
    [allCards],
  );
  const visible = useMemo(() => {
    const q = norm(text);
    const result = allCards.filter((card) => {
      if (category !== "all" && effectiveCategory(card.place) !== category) return false;
      if (country !== "all" && card.city.country !== country) return false;
      if (cityId !== "all" && card.city.id !== cityId) return false;
      if (tripId !== "all" && !card.trips.some((t) => t.id === tripId)) return false;
      if (year !== "all" && String(card.year ?? "") !== year) return false;
      if (
        q &&
        ![
          card.place.name,
          effectiveCategory(card.place),
          card.city.name,
          card.city.country,
          card.year,
          ...card.trips.map((t) => t.name),
        ].some((v) => norm(String(v ?? "")).includes(q))
      )
        return false;
      return true;
    });
    return result.sort((a, b) => {
      if (sort === "category")
        return (
          PLACE_CATEGORIES.indexOf(effectiveCategory(a.place)) -
            PLACE_CATEGORIES.indexOf(effectiveCategory(b.place)) ||
          a.city.country.localeCompare(b.city.country) ||
          a.city.name.localeCompare(b.city.name) ||
          a.place.name.localeCompare(b.place.name)
        );
      if (sort === "name") return a.place.name.localeCompare(b.place.name);
      if (sort === "city")
        return a.city.name.localeCompare(b.city.name) || a.place.name.localeCompare(b.place.name);
      if (sort === "year") return (a.year ?? 9999) - (b.year ?? 9999);
      return (
        a.city.country.localeCompare(b.city.country) ||
        a.city.name.localeCompare(b.city.name) ||
        a.place.name.localeCompare(b.place.name)
      );
    });
  }, [allCards, category, country, cityId, tripId, year, text, sort]);

  const publicCityPath = (id: string) => (publicMode ? "/explore/cities/$id" : "/cities/$id");
  const publicTripPath = (id: string) => (publicMode ? "/explore/trips/$id" : "/trips/$id");
  const galleryPath = publicMode ? "/explore/gallery" : "/gallery";

  const dialogCard = selected ?? directCard;
  return (
    <div className={publicMode ? "min-h-screen bg-background" : "space-y-8"}>
      {initialPlaceId && isLoading && (
        <p className="p-8 text-muted-foreground">Cargando el lugar.</p>
      )}
      {initialPlaceId && error && (
        <p className="p-8 text-destructive">No se pudo cargar el lugar.</p>
      )}
      {!initialPlaceId && (
        <>
          {publicMode ? (
            <div className="bg-ink">
              <div className="container mx-auto px-6 pb-12 pt-28">
                <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
                  Explora
                </p>
                <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
                  Lugares imprescindibles
                </h1>
                <p className="mt-3 max-w-2xl text-cream/75">
                  Los lugares que merece la pena no perderse, ordenados por tus viajes y ciudades.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
                  Destinos
                </p>
                <h1 className="mt-2 font-display text-4xl font-bold md:text-5xl">
                  Lugares imprescindibles
                </h1>
              </div>
            </div>
          )}
          <main className="container mx-auto px-6 py-10">
            <div className="mb-8 grid w-full grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft md:grid-cols-[minmax(0,1fr)_minmax(11rem,14rem)_minmax(11rem,14rem)_auto] md:items-center">
              <div className="relative min-w-0 w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Buscar lugar, ciudad, país o viaje"
                  className="pl-9"
                />
              </div>
              {false && (
                <>
                  <Select value={country} onValueChange={() => {}}>
                    <SelectTrigger className="hidden">
                      <SelectValue placeholder="País" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los países</SelectItem>
                      {countries.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={cityId} onValueChange={() => {}}>
                    <SelectTrigger className="hidden">
                      <SelectValue placeholder="Ciudad" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las ciudades</SelectItem>
                      {cities.map((value) => (
                        <SelectItem key={value.id} value={value.id}>
                          {value.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={tripId} onValueChange={() => {}}>
                    <SelectTrigger className="hidden">
                      <SelectValue placeholder="Viaje" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los viajes</SelectItem>
                      {trips.map((value) => (
                        <SelectItem key={value.id} value={value.id}>
                          {value.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={year} onValueChange={() => {}}>
                    <SelectTrigger className="hidden">
                      <SelectValue placeholder="Año" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los años</SelectItem>
                      {years.map((value) => (
                        <SelectItem key={value} value={String(value)}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-full" aria-label="Filtrar por categoría">
                  <SelectValue placeholder="Categoría" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las categorías</SelectItem>
                  {PLACE_CATEGORIES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Ordenar" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="country">Ordenar por país</SelectItem>
                  <SelectItem value="city">Ordenar por ciudad</SelectItem>
                  <SelectItem value="name">Ordenar por lugar</SelectItem>
                  <SelectItem value="category">Ordenar por categoría</SelectItem>
                  <SelectItem value="year">Ordenar por año</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm font-medium">
                <Checkbox
                  checked={essentialOnly}
                  onCheckedChange={(checked) => setEssentialOnly(checked === true)}
                  aria-label="Solo imprescindibles"
                />
                Solo imprescindibles
              </label>
            </div>
            {!isLoading && !error && (
              <p className="mb-6 text-sm text-muted-foreground">
                {visible.length} {visible.length === 1 ? "lugar" : "lugares"}
                {category !== "all" ? ` de ${category}` : ""}
                {essentialOnly ? " imprescindibles" : " en total"}
              </p>
            )}
            {isLoading ? (
              <p className="text-muted-foreground">Cargando lugares.</p>
            ) : error ? (
              <p className="text-destructive">No se pudieron cargar los lugares.</p>
            ) : visible.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-14 text-center text-muted-foreground">
                No hay lugares{essentialOnly ? " imprescindibles" : ""} que coincidan con los
                filtros.
              </div>
            ) : (
              <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visible.map((card, index) => (
                  <EssentialPlaceCard
                    key={card.place.id}
                    card={card}
                    rotation={bgRotations[index % bgRotations.length]}
                    onOpen={() => setSelected(card)}
                  />
                ))}
              </div>
            )}
          </main>
        </>
      )}
      <Dialog
        open={!!dialogCard}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            if (initialPlaceId) onInitialClose ? onInitialClose() : window.history.back();
          }
        }}
      >
        {dialogCard && (
          <PlaceDetail
            card={dialogCard}
            publicMode={publicMode}
            cityPath={publicCityPath(dialogCard.city.id)}
            tripPath={publicTripPath}
            galleryPath={galleryPath}
          />
        )}
      </Dialog>
    </div>
  );
}

function EssentialPlaceCard({
  card,
  rotation,
  onOpen,
}: {
  card: PlaceCard;
  rotation: string;
  onOpen: () => void;
}) {
  const media = card.media;
  return (
    <div className={`relative ${rotation}`}>
      <PublicEngagement
        targetType="place"
        targetId={card.place.id}
        targetName={card.place.name}
      />
      <div
        onClick={onOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") onOpen();
        }}
        className="group w-full text-left transition hover:z-10 hover:rotate-0 hover:scale-[1.02]"
      >
      <article className="overflow-hidden bg-white p-3 pb-5 shadow-[0_8px_20px_rgba(30,55,55,0.16)]">
        <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
          {media?.kind === "photo" && media.storage_path ? (
            <HeicImage
              storagePath={media.storage_path}
              alt={card.place.name}
              className="h-full w-full object-cover"
            />
          ) : media?.kind === "instagram" && media.url ? (
            <iframe
              src={`${media.url.replace(/\/$/, "")}/embed`}
              title={card.place.name}
              loading="lazy"
              scrolling="no"
              className="pointer-events-none h-[calc(100%+13mm)] w-full -translate-y-[13mm] border-0 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-primary">
              <Landmark className="h-14 w-14" />
            </div>
          )}
        </div>
        <div className="px-2 pt-3">
          <h2 className="font-display text-lg font-semibold">{card.place.name}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {card.city.name} · {card.city.country}
            {card.trips[0]?.name ? ` · ${card.trips[0].name}` : ""}
          </p>
        </div>
      </article>
      </div>
    </div>
  );
}

function categoryIcon(category: string | null | undefined) {
  const normalized = normalizePlaceCategory(category);
  const Icon = {
    Aeropuerto: Plane,
    Comercio: Store,
    "Estación": TrainFront,
    Mercado: Store,
    Mirador: Eye,
    Monumento: Landmark,
    Museo: Landmark,
    Naturaleza: Trees,
    "Ocio nocturno": MoonStar,
    Otro: Sparkles,
    Parque: Trees,
    Playa: Umbrella,
    Templos: Landmark,
    "Zona arqueológica": Landmark,
    "Paseos y plazas": Footprints,
  }[normalized ?? "Otro"];
  return <Icon className="h-5 w-5" aria-label={normalized ?? undefined} />;
}

export function PlaceDetail({
  card,
  publicMode,
  cityPath,
  tripPath,
  galleryPath,
}: {
  card: PlaceCard;
  publicMode: boolean;
  cityPath: string;
  tripPath: (id: string) => string;
  galleryPath: string;
}) {
  const [mediaOpen, setMediaOpen] = useState(false);
  const cityPoint: MapPoint = {
    id: card.city.id,
    name: card.city.name,
    lat: Number(card.city.lat),
    lng: Number(card.city.lng),
  };
  const placePoint: MapPoint | null =
    card.place.lat != null && card.place.lng != null
      ? {
          id: card.place.id,
          name: card.place.name,
          lat: Number(card.place.lat),
          lng: Number(card.place.lng),
        }
      : null;
  const cityMapPoints =
    Number.isFinite(cityPoint.lat) && Number.isFinite(cityPoint.lng)
      ? [cityPoint, ...(placePoint ? [placePoint] : [])]
      : placePoint
        ? [placePoint]
        : [];
  const siteType = card.place.site_type ?? "place";
  const gallerySearch = {
    trip: undefined,
    city: card.city.id,
    site: `${siteType}:${card.place.id}`,
    upload: false,
  } as any;
  return (
    <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="font-display text-3xl">{card.place.name}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-6 md:grid-cols-[1.2fr_.8fr]">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4 text-primary" />
            {card.city.name} · {card.city.country}
          </p>
          <div className="mt-4 flex items-center gap-3 text-primary">
            {siteType === "place" ? (
              categoryIcon(card.place.category)
            ) : siteType === "restaurant" ? (
              <Store className="h-5 w-5" aria-label="Restaurante" />
            ) : (
              <MoonStar className="h-5 w-5" aria-label="Hotel" />
            )}
            {card.place.visited && (
              <CheckCircle2 className="h-5 w-5 text-green-600" aria-label="Lugar visitado" />
            )}
          </div>
          {card.media && (
            <button
              type="button"
              onClick={() => setMediaOpen(true)}
              className="mt-5 block w-full overflow-hidden rounded-2xl border border-border bg-secondary text-left shadow-soft focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Ampliar contenido multimedia del lugar"
            >
              {card.media.kind === "photo" && card.media.storage_path ? (
                <HeicImage
                  storagePath={card.media.storage_path}
                  alt={`Imagen de ${card.place.name}`}
                  className="max-h-[26rem] w-full object-cover"
                />
              ) : card.media.kind === "instagram" && card.media.url ? (
                <iframe
                  src={`${card.media.url.replace(/\/$/, "")}/embed`}
                  title={`Publicación de Instagram de ${card.place.name}`}
                  loading="lazy"
                  scrolling="no"
                  className="pointer-events-none h-[26rem] w-full border-0 bg-white"
                />
              ) : null}
            </button>
          )}
          {card.media && (
            <MediaViewerDialog
              items={(
                card.mediaItems ?? [
                  {
                    id: card.media.id,
                    kind: card.media.kind,
                    storage_path: card.media.storage_path,
                    url: card.media.url,
                    caption: card.media.caption,
                  },
                ]
              ).map((item) => ({
                id: item.id,
                kind: item.kind,
                storage_path: item.storage_path,
                url: item.url,
                caption: item.caption,
              }))}
              selectedId={card.media.id}
              open={mediaOpen}
              onOpenChange={setMediaOpen}
            />
          )}
          {card.place.description && (
            <p className="mt-5 leading-relaxed text-foreground/85">{card.place.description}</p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={cityPath as any} params={{ id: card.city.id } as any}>
                <MapPin className="h-4 w-4" /> Ver ciudad
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to={galleryPath as any} search={gallerySearch}>
                <Camera className="h-4 w-4" /> Ver galería del lugar
              </Link>
            </Button>
            {card.place.google_maps_url && (
              <Button asChild variant="outline" size="sm">
                <a href={card.place.google_maps_url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" /> Google Maps
                </a>
              </Button>
            )}
            {card.place.website && (
              <Button asChild variant="outline" size="sm">
                <a href={card.place.website} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" /> Sitio web
                </a>
              </Button>
            )}
          </div>
          {card.trips.length > 0 && (
            <div className="mt-7">
              <h3 className="font-display text-xl font-semibold">Viajes relacionados</h3>
              <div className="mt-3 space-y-2">
                {card.trips.map((trip) => (
                  <Link
                    key={trip.id}
                    to={tripPath(trip.id) as any}
                    params={{ id: trip.id } as any}
                    className="block rounded-lg border border-border bg-card p-3 transition hover:bg-secondary"
                  >
                    <span className="font-medium">{trip.name}</span>
                    {trip.start_date && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {trip.start_date.slice(0, 4)}
                      </span>
                    )}
                    {trip.description && (
                      <span className="mt-1 block text-sm text-muted-foreground line-clamp-2">
                        {trip.description}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="space-y-5">
          <div className="rotate-1 bg-white p-3 shadow-[0_8px_18px_rgba(30,55,55,0.16)]">
            <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
              Ciudad en el país
            </p>
            {Number.isFinite(cityPoint.lat) && Number.isFinite(cityPoint.lng) ? (
              <PointsMap
                points={[cityPoint]}
                zoom={4}
                className="h-48 w-full border border-border"
              />
            ) : (
              <div className="flex h-48 items-center justify-center bg-secondary text-sm text-muted-foreground">
                Sin coordenadas de la ciudad
              </div>
            )}
          </div>
          <div className="-rotate-1 bg-white p-3 shadow-[0_8px_18px_rgba(30,55,55,0.16)]">
            <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
              Lugar en la ciudad
            </p>
            {cityMapPoints.length > 0 ? (
              <PointsMap
                points={cityMapPoints}
                zoom={14}
                className="h-48 w-full border border-border"
              />
            ) : (
              <div className="flex h-48 items-center justify-center bg-secondary text-sm text-muted-foreground">
                Sin coordenadas del lugar
              </div>
            )}
          </div>
        </div>
      </div>
    </DialogContent>
  );
}
