import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { PublicEngagement } from "@/components/PublicEngagement";
import { instagramEmbedUrl } from "@/lib/instagram";

import { Camera, Instagram, Search, Star } from "lucide-react";

import { Input } from "@/components/ui/input";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/explore/gallery")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : undefined,
    site: typeof search.site === "string" ? search.site : undefined,
    type:
      search.type === "photo" || search.type === "instagram"
        ? (search.type as "photo" | "instagram")
        : undefined,
  }),
  head: () => ({
    meta: [{ title: "Galería pública · Atlas" }],
  }),
  ssr: false,
  component: PublicGalleryPage,
});

type SortBy = "city" | "country";

type City = {
  id: string;
  name: string | null;
  country: string | null;
};

type PublicPhoto = {
  kind: "photo";
  id: string;
  storage_path: string;
  caption: string | null;
  category: string | null;
  site_name: string | null;
  city_name: string | null;
  country: string | null;
  city_id: string | null;
  site_id: string | null;
  site_type: string | null;
  created_at: string | null;
  is_favorite: boolean;
};

type PublicInstagram = Omit<PublicPhoto, "kind" | "storage_path" | "category"> & {
  kind: "instagram";
  url: string;
};

type PublicItem = PublicPhoto | PublicInstagram;

type EnrichedPublicPhoto = PublicPhoto & {
  resolved_city_name: string | null;
  resolved_country: string | null;
};

const PUBLIC_PAGE_SIZE = 500;

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[(),]/g, " ")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchPublicPhotos(queryText: string, favoritesOnly: boolean, favoriteIds: string[]) {
  const result: PublicPhoto[] = [];
  let from = 0;
  while (true) {
    const request = supabase
      .from("photos")
      .select(
        "id,storage_path,caption,category,site_name,city_name,country,city_id,site_id,site_type,created_at,is_favorite",
      )
      .eq("visibility", "public");
    const { data, error } = await request
      .order("created_at", { ascending: false })
      .range(from, from + PUBLIC_PAGE_SIZE - 1);
    if (error) throw error;
    const rawPage = data ?? [];
    const page = rawPage
      .map((row: any) => ({
        ...row,
        kind: "photo" as const,
        is_favorite: Boolean(row.is_favorite) || favoriteIds.includes(row.id),
      }))
      .filter((row) => {
        if (favoritesOnly && !row.is_favorite && !favoriteIds.includes(row.id)) return false;
        if (!queryText) return true;
        return [row.caption, row.site_name, row.city_name, row.country].some((value) =>
          normalizeSearchText(String(value ?? "")).includes(queryText),
        );
      });
    result.push(...page);
    if (rawPage.length < PUBLIC_PAGE_SIZE) break;
    from += PUBLIC_PAGE_SIZE;
  }
  return result;
}

async function fetchPublicInstagram(
  queryText: string,
  favoritesOnly: boolean,
  favoriteIds: string[],
) {
  const result: PublicInstagram[] = [];
  let from = 0;
  while (true) {
    const request = supabase
      .from("instagram_embeds")
      .select(
        "id,url,caption,site_name,city_name,country,city_id,site_id,site_type,created_at,is_favorite",
      )
      .eq("visibility", "public");
    const { data, error } = await request
      .order("created_at", { ascending: false })
      .range(from, from + PUBLIC_PAGE_SIZE - 1);
    if (error) throw error;
    const rawPage = data ?? [];
    const page = rawPage
      .map((row: any) => ({
        ...row,
        kind: "instagram" as const,
        is_favorite: Boolean(row.is_favorite) || favoriteIds.includes(row.id),
      }))
      .filter((row) => {
        if (favoritesOnly && !row.is_favorite && !favoriteIds.includes(row.id)) return false;
        if (!queryText) return true;
        return [row.caption, row.site_name, row.city_name, row.country].some((value) =>
          normalizeSearchText(String(value ?? "")).includes(queryText),
        );
      });
    result.push(...page);
    if (rawPage.length < PUBLIC_PAGE_SIZE) break;
    from += PUBLIC_PAGE_SIZE;
  }
  return result;
}

function PublicGalleryPage() {
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q ?? "");
  const [sortBy, setSortBy] = useState<SortBy>("country");
  // En la entrada pública se priorizan los posts favoritos; las fotografías
  // se pueden activar manualmente desde el filtro de tipo. Al llegar desde
  // un destacado de la portada (con búsqueda o tipo), se muestra ese tipo
  // sin limitar a favoritos, para que la foto o el post elegido aparezca.
  const [typeFilter, setTypeFilter] = useState<Set<"photo" | "instagram">>(
    () => new Set([search.type ?? "instagram"]),
  );
  const [favoritesOnly, setFavoritesOnly] = useState(!search.q && !search.type);
  const [viewerItem, setViewerItem] = useState<PublicItem | null>(null);

  const { data: cities, isLoading: isLoadingCities } = useQuery({
    queryKey: ["public-gallery-cities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cities").select("id,name,country");

      if (error) throw error;

      return (data ?? []) as City[];
    },
  });

  const cityMap = useMemo(() => {
    const map = new Map<string, City>();

    (cities ?? []).forEach((city) => {
      map.set(city.id, city);
    });

    return map;
  }, [cities]);

  const { data: items, isLoading: isLoadingItems } = useQuery({
    queryKey: ["public-gallery-items", query, favoritesOnly, search.site],
    queryFn: async () => {
      const q = normalizeSearchText(query);

      const favoriteIds: { photo: string[]; instagram: string[] } = { photo: [], instagram: [] };
      if (favoritesOnly) {
        const { data: favoriteRows, error: favoriteError } = await supabase.rpc(
          "public_gallery_favorite_ids",
        );
        if (!favoriteError) {
          for (const row of favoriteRows ?? []) {
            if (row.target_type === "photo") favoriteIds.photo.push(row.target_id);
            if (row.target_type === "instagram") favoriteIds.instagram.push(row.target_id);
          }
        }
      }

      const [photos, instagram] = await Promise.all([
        fetchPublicPhotos(q, favoritesOnly, favoriteIds.photo),
        q || favoritesOnly || search.type === "instagram"
          ? fetchPublicInstagram(q, favoritesOnly, favoriteIds.instagram)
          : Promise.resolve([] as PublicInstagram[]),
      ]);
      return [...photos, ...instagram] as PublicItem[];
    },
  });

  const hasInstagramRequiredFilter =
    favoritesOnly || query.trim().length > 0 || search.type === "instagram";
  const toggleFavoritesFilter = () => {
    setFavoritesOnly((current) => {
      const next = !current;
      if (next) setTypeFilter(new Set(["photo", "instagram"]));
      return next;
    });
  };
  useEffect(() => {
    if (!favoritesOnly && !hasInstagramRequiredFilter && typeFilter.has("instagram"))
      setTypeFilter(new Set(["photo"]));
  }, [favoritesOnly, hasInstagramRequiredFilter, typeFilter]);

  const toggleTypeFilter = (next: "photo" | "instagram") => {
    if (next === "instagram" && !hasInstagramRequiredFilter) return;
    setTypeFilter((current) => {
      if (current.size === 1 && current.has(next)) return current;
      const updated = new Set(current);
      if (updated.has(next)) updated.delete(next);
      else updated.add(next);
      return updated.size > 0 ? updated : new Set(["photo"]);
    });
  };

  const visibleItems = useMemo(() => {
    const siteFilter = search.site?.match(/^([^:]+):(.+)$/);
    const enrichedItems: Array<
      PublicItem & { resolved_city_name: string | null; resolved_country: string | null }
    > = (items ?? [])
      .filter(
        (item) =>
          typeFilter.has(item.kind) &&
          (!favoritesOnly || item.is_favorite) &&
          (!siteFilter || (item.site_type === siteFilter[1] && item.site_id === siteFilter[2])),
      )
      .map((item) => {
        const city = item.city_id ? cityMap.get(item.city_id) : undefined;

        const resolvedCityName = item.city_name || city?.name || null;

        const resolvedCountry = item.country || city?.country || null;

        return {
          ...item,
          resolved_city_name: resolvedCityName,
          resolved_country: resolvedCountry,
        };
      });

    return enrichedItems.slice().sort((a, b) => {
      if (sortBy === "city") {
        return (
          (a.resolved_city_name ?? "").localeCompare(b.resolved_city_name ?? "", "es", {
            sensitivity: "base",
          }) ||
          (a.resolved_country ?? "").localeCompare(b.resolved_country ?? "", "es", {
            sensitivity: "base",
          }) ||
          (a.site_name ?? "").localeCompare(b.site_name ?? "", "es", { sensitivity: "base" }) ||
          (a.caption ?? "").localeCompare(b.caption ?? "", "es", { sensitivity: "base" })
        );
      }

      return (
        (a.resolved_country ?? "").localeCompare(b.resolved_country ?? "", "es", {
          sensitivity: "base",
        }) ||
        (a.resolved_city_name ?? "").localeCompare(b.resolved_city_name ?? "", "es", {
          sensitivity: "base",
        }) ||
        (a.site_name ?? "").localeCompare(b.site_name ?? "", "es", { sensitivity: "base" }) ||
        (a.caption ?? "").localeCompare(b.caption ?? "", "es", { sensitivity: "base" })
      );
    });
  }, [items, cityMap, sortBy, typeFilter, favoritesOnly, search.site]);

  const isLoading = isLoadingItems || isLoadingCities;

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-ink">
        <SiteHeader />

        <div className="container mx-auto px-6 pb-12 pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Explora</p>

          <h1 className="mt-2 font-display text-4xl font-bold text-cream md:text-5xl">
            Galería pública
          </h1>

          <p className="mt-3 max-w-2xl text-cream/75">
            Fotografías compartidas por nuestros viajeros.
          </p>
        </div>
      </div>

      <main className="container mx-auto px-6 py-12">
        <div className="mb-8 flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por descripción, sitio, ciudad o país..."
                className="pl-9"
              />
            </div>

            <Select value={sortBy} onValueChange={(value) => setSortBy(value as SortBy)}>
              <SelectTrigger className="sm:w-56">
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value="country">Ordenar por país</SelectItem>

                <SelectItem value="city">Ordenar por ciudad</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleFavoritesFilter}
              aria-pressed={favoritesOnly}
              title={favoritesOnly ? "Mostrar todo el contenido público" : "Mostrar solo favoritos"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${favoritesOnly ? "border-amber-300 bg-amber-50 text-amber-600" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Star className={`h-3.5 w-3.5 ${favoritesOnly ? "fill-current" : ""}`} /> Favoritos
            </button>
            <button
              type="button"
              onClick={() => toggleTypeFilter("photo")}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${typeFilter.has("photo") ? "border-red-300 bg-red-50 text-red-600" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Camera className="h-3.5 w-3.5" /> Fotografías
            </button>
            <button
              type="button"
              disabled={!hasInstagramRequiredFilter}
              onClick={() => toggleTypeFilter("instagram")}
              title={
                hasInstagramRequiredFilter
                  ? "Mostrar publicaciones de Instagram"
                  : "Introduce texto para activar Instagram"
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${typeFilter.has("instagram") ? "border-red-300 bg-red-50 text-red-600" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Instagram className="h-3.5 w-3.5" /> Instagram
            </button>
            <span className="text-xs text-muted-foreground">
              Instagram requiere un filtro de texto.
            </span>
          </div>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : visibleItems.length > 0 ? (
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleItems.map((photo) => {
              const meta = [photo.site_name, photo.resolved_city_name, photo.resolved_country]
                .filter(Boolean)
                .join(" · ");

              return (
                <div key={photo.id} className="relative">
                  <PublicEngagement
                    targetType={photo.kind}
                    targetId={photo.id}
                    targetName={
                      photo.caption ??
                      (photo.kind === "photo" ? "Fotografía" : "Publicación de Instagram")
                    }
                    className={
                      photo.kind === "instagram"
                        ? "left-auto right-1 w-[39%] justify-end rounded-md border-0 bg-white px-2 py-1 text-foreground shadow-md"
                        : undefined
                    }
                  />
                  <div
                    onClick={() => setViewerItem(photo)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") setViewerItem(photo);
                    }}
                    className="relative block w-full cursor-zoom-in overflow-hidden rounded-xl bg-secondary shadow-soft"
                  >
                  {photo.kind === "photo" ? (
                    <HeicImage
                      storagePath={photo.storage_path}
                      alt={photo.caption ?? ""}
                      className="block h-auto w-full"
                    />
                  ) : (
                    <>
                      <iframe
                        src={instagramEmbedUrl(photo.url) ?? undefined}
                        title={photo.caption ?? "Instagram"}
                        loading="lazy"
                        scrolling="no"
                        className="h-[520px] w-full rounded-xl border-0 bg-white"
                      />
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setViewerItem(photo);
                        }}
                        aria-label="Ampliar post de Instagram"
                        className="absolute inset-x-0 top-0 z-10 h-[18%] cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setViewerItem(photo);
                        }}
                        aria-label="Ampliar post de Instagram"
                        className="absolute inset-x-0 bottom-0 z-10 h-[12%] cursor-zoom-in"
                      />
                    </>
                  )}

                  </div>

                  {(photo.caption || meta) && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent p-2 text-cream">
                      {photo.caption && (
                        <p className="line-clamp-2 text-[11px] leading-tight">{photo.caption}</p>
                      )}

                      {meta && (
                        <p className="mt-0.5 text-[10px] leading-tight text-cream/75">{meta}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-16 text-center">
            <Camera className="mx-auto h-10 w-10 text-muted-foreground" />

            <p className="mt-4 text-muted-foreground">
              No se han encontrado fotografías que coincidan con tu búsqueda.
            </p>

            <Link
              to="/login"
              search={{ mode: "signup" }}
              className="mt-4 inline-block text-sm font-medium text-primary underline"
            >
              Sube la primera
            </Link>
          </div>
        )}
        <MediaViewerDialog
          items={
            viewerItem
              ? [
                  {
                    id: viewerItem.id,
                    kind: viewerItem.kind,
                    storage_path: viewerItem.kind === "photo" ? viewerItem.storage_path : undefined,
                    url: viewerItem.kind === "instagram" ? viewerItem.url : undefined,
                    caption: viewerItem.caption,
                  },
                ]
              : []
          }
          selectedId={viewerItem?.id}
          open={Boolean(viewerItem)}
          onOpenChange={(open) => {
            if (!open) setViewerItem(null);
          }}
        />
      </main>
    </div>
  );
}
