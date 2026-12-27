import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, Home, MapPin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { HeicImage } from "@/components/HeicImage";
import heroImg from "@/assets/hero-travel.jpg";
import {
  DEFAULT_HOME_SETTINGS,
  DEFAULT_TRAVELER_USERNAME,
  fetchHomePageSettings,
  fetchTravelerOptions,
  saveHomePageSettings,
  type HomeBackground,
} from "@/lib/home-page";

/**
 * Parámetros privados de la portada pública: versión (original o nueva),
 * foto de inicio, color de fondo y viajero cuyos datos públicos se
 * muestran. La portada los aplica; sin acceso a la base de datos muestra
 * la portada nueva con la foto guardada, beis claro y todos los viajeros.
 */
export function HomePageSettings() {
  const queryClient = useQueryClient();
  const { data: settings = DEFAULT_HOME_SETTINGS } = useQuery({
    queryKey: ["admin-home-page-settings"],
    queryFn: fetchHomePageSettings,
  });
  const { data: travelers = [] } = useQuery({
    queryKey: ["admin-home-travelers"],
    queryFn: fetchTravelerOptions,
  });
  // Selector de foto de galería: TODAS las fotos públicas del repositorio
  // (las privadas no se verían en la portada pública, que exige
  // visibility = public), con filtro por ciudad, búsqueda libre y
  // paginación de 60 en 60 para no cargar miles de miniaturas.
  const PAGE_SIZE = 60;
  const [cityFilter, setCityFilter] = useState("");
  const [photoSearch, setPhotoSearch] = useState("");
  const [photoPage, setPhotoPage] = useState(0);
  useEffect(() => setPhotoPage(0), [cityFilter, photoSearch]);
  const { data: galleryCities = [] } = useQuery({
    queryKey: ["admin-home-gallery-cities"],
    enabled: settings.heroSource === "gallery",
    queryFn: async () => {
      const names = new Set<string>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("photos")
          .select("city_name")
          .eq("visibility", "public")
          .not("city_name", "is", null)
          .order("city_name")
          .range(from, from + 999);
        if (error) throw error;
        for (const row of data ?? []) if (row.city_name) names.add(row.city_name);
        if ((data ?? []).length < 1000) break;
      }
      return [...names].sort((a, b) => a.localeCompare(b, "es"));
    },
  });
  const { data: galleryResult } = useQuery({
    queryKey: ["admin-home-gallery-photos", cityFilter, photoSearch, photoPage],
    enabled: settings.heroSource === "gallery",
    queryFn: async () => {
      let query = supabase
        .from("photos")
        .select("id,storage_path,url,caption,site_name,city_name,created_at", { count: "exact" })
        .eq("visibility", "public")
        .order("created_at", { ascending: false });
      if (cityFilter) query = query.eq("city_name", cityFilter);
      const term = photoSearch.trim().replace(/[%_,()]/g, " ");
      if (term)
        query = query.or(
          `caption.ilike.%${term}%,site_name.ilike.%${term}%,city_name.ilike.%${term}%`,
        );
      const { data, error, count } = await query.range(
        photoPage * PAGE_SIZE,
        photoPage * PAGE_SIZE + PAGE_SIZE - 1,
      );
      if (error) throw error;
      return { photos: data ?? [], total: count ?? 0 };
    },
  });
  const galleryPhotos = galleryResult?.photos ?? [];
  const galleryTotal = galleryResult?.total ?? 0;
  const galleryPages = Math.max(1, Math.ceil(galleryTotal / PAGE_SIZE));
  const { data: selectedHeroPhoto } = useQuery({
    queryKey: ["admin-home-selected-hero-photo", settings.heroPhotoId],
    enabled: settings.heroSource === "gallery" && Boolean(settings.heroPhotoId),
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("id,storage_path,url,caption,site_name,city_name")
        .eq("id", settings.heroPhotoId!)
        .maybeSingle();
      return data ?? null;
    },
  });

  // Ciudades destacadas de la portada nueva: selección manual de 4, en
  // orden, guardada en home_featured_city_ids. Sin selección (o con menos
  // de 4), la portada completa con las favoritas de más lugares
  // imprescindibles.
  const [featuredCitySearch, setFeaturedCitySearch] = useState("");
  const { data: publicCities = [] } = useQuery({
    queryKey: ["admin-home-featured-cities-options"],
    queryFn: async () => {
      const rows: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("cities")
          .select("id,name,country,cover_url")
          .eq("visibility", "public")
          .order("name")
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return rows;
    },
  });
  const selectedFeaturedCities = settings.featuredCityIds
    .map((id) => publicCities.find((city: any) => city.id === id))
    .filter(Boolean);
  const { data: featuredCityPhotos = {} } = useQuery({
    queryKey: ["admin-home-featured-city-photos", settings.featuredCityIds.join(",")],
    enabled: settings.featuredCityIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("photos")
        .select("city_id,storage_path")
        .in("city_id", settings.featuredCityIds)
        .eq("visibility", "public")
        .order("is_cover", { ascending: false })
        .order("is_favorite", { ascending: false })
        .order("created_at", { ascending: false });
      const byCity: Record<string, string> = {};
      for (const photo of data ?? [])
        if (photo.city_id && photo.storage_path && !byCity[photo.city_id])
          byCity[photo.city_id] = photo.storage_path;
      return byCity;
    },
  });
  const featuredCityTerm = featuredCitySearch.trim().toLowerCase();
  const featuredCityResults = featuredCityTerm
    ? publicCities
        .filter(
          (city: any) =>
            !settings.featuredCityIds.includes(city.id) &&
            `${city.name ?? ""} ${city.country ?? ""}`.toLowerCase().includes(featuredCityTerm),
        )
        .slice(0, 12)
    : [];

  const adminTraveler = travelers.find((t) => t.isAdmin);
  const selectedTravelerId = settings.travelerUserId ?? adminTraveler?.id ?? "";

  const save = async (update: Parameters<typeof saveHomePageSettings>[0]) => {
    const { error } = await saveHomePageSettings(update);
    if (error) {
      toast.error(
        `No se pudo guardar. Si acabas de desplegar, aplica primero la migración de parámetros de portada. (${error})`,
      );
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["admin-home-page-settings"] });
    queryClient.invalidateQueries({ queryKey: ["home-page-settings"] });
    queryClient.invalidateQueries({ queryKey: ["home-page-data"] });
    toast.success("Parámetro de portada guardado.");
  };

  const backgrounds: Array<{ value: HomeBackground; label: string; swatch: string }> = [
    { value: "beige", label: "Beis claro", swatch: "#f7f1e3" },
    { value: "dark-brown", label: "Marrón oscuro", swatch: "#2b1a12" },
  ];

  return (
    <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-center gap-3">
        <Home className="h-5 w-5 text-primary" />
        <h2 className="font-display text-xl font-semibold">Parámetros de la portada</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Se configuran aquí, en privado, y la página de inicio pública los aplica.
      </p>

      <fieldset className="mt-6">
        <legend className="text-sm font-semibold">Versión de la portada</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-checked:border-primary has-checked:bg-secondary/50">
            <input
              type="radio"
              name="home-version"
              className="mt-1"
              checked={settings.version === "original"}
              onChange={() => void save({ home_version: "original" })}
            />
            <span className="text-sm">
              <span className="block font-medium">Portada original</span>
              <span className="text-muted-foreground">
                La página de inicio de siempre, conservada tal cual.
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-checked:border-primary has-checked:bg-secondary/50">
            <input
              type="radio"
              name="home-version"
              className="mt-1"
              checked={settings.version === "new"}
              onChange={() => void save({ home_version: "new" })}
            />
            <span className="text-sm">
              <span className="block font-medium">Portada nueva</span>
              <span className="text-muted-foreground">
                La nueva, con buscador, contadores y favoritos. Es la que se muestra por defecto.
              </span>
            </span>
          </label>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          El cambio se refleja en la página de inicio al recargarla. Los parámetros de abajo solo
          afectan a la portada nueva.
        </p>
      </fieldset>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <fieldset>
          <legend className="text-sm font-semibold">Foto de portada</legend>
          <div className="mt-3 space-y-3">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-3 has-checked:border-primary has-checked:bg-secondary/50">
              <input
                type="radio"
                name="home-hero-source"
                checked={settings.heroSource === "saved"}
                onChange={() => void save({ home_hero_source: "saved" })}
              />
              <img
                src={heroImg}
                alt="Foto de portada guardada"
                className="h-14 w-20 rounded-md object-cover"
              />
              <span className="text-sm">
                <span className="block font-medium">Foto de portada guardada</span>
                <span className="text-muted-foreground">
                  Por defecto siempre, incluso sin acceso a la base de datos.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-3 has-checked:border-primary has-checked:bg-secondary/50">
              <input
                type="radio"
                name="home-hero-source"
                checked={settings.heroSource === "gallery"}
                onChange={() => void save({ home_hero_source: "gallery" })}
              />
              <span className="text-sm">
                <span className="block font-medium">Foto de la galería</span>
                <span className="text-muted-foreground">
                  Elige abajo cualquier foto pública de tu repositorio, con filtro por ciudad.
                </span>
              </span>
            </label>
          </div>
          {settings.heroSource === "gallery" && (
            <div className="mt-3 space-y-3">
              {selectedHeroPhoto && (
                <figure className="overflow-hidden rounded-xl border border-border">
                  {selectedHeroPhoto.storage_path ? (
                    <HeicImage
                      storagePath={selectedHeroPhoto.storage_path}
                      alt={selectedHeroPhoto.caption ?? "Foto de portada elegida"}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  ) : (
                    <img
                      src={selectedHeroPhoto.url}
                      alt={selectedHeroPhoto.caption ?? "Foto de portada elegida"}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  )}
                  <figcaption className="px-3 py-2 text-xs text-muted-foreground">
                    Foto elegida
                    {selectedHeroPhoto.city_name ? ` · ${selectedHeroPhoto.city_name}` : ""}
                    {selectedHeroPhoto.site_name ? ` · ${selectedHeroPhoto.site_name}` : ""}
                  </figcaption>
                </figure>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs font-medium">
                  Ciudad
                  <select
                    value={cityFilter}
                    onChange={(event) => setCityFilter(event.target.value)}
                    className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                  >
                    <option value="">Todas las ciudades</option>
                    {galleryCities.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium">
                  Buscar
                  <input
                    type="search"
                    value={photoSearch}
                    onChange={(event) => setPhotoSearch(event.target.value)}
                    placeholder="Sitio, ciudad o pie de foto"
                    className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                  />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                {galleryTotal.toLocaleString("es-ES")} fotos públicas
                {cityFilter ? ` en ${cityFilter}` : ""}. Las privadas no se muestran: no se
                verían en la portada pública.
              </p>
              <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                {galleryPhotos.map((photo: any) => {
                  const selected = settings.heroPhotoId === photo.id;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() =>
                        void save({ home_hero_source: "gallery", home_hero_photo_id: photo.id })
                      }
                      aria-pressed={selected}
                      title={
                        photo.caption || photo.site_name || photo.city_name || "Foto de la galería"
                      }
                      className={`relative aspect-[4/3] overflow-hidden rounded-lg border-2 transition ${
                        selected ? "border-primary" : "border-transparent hover:border-primary/50"
                      }`}
                    >
                      {photo.storage_path ? (
                        <HeicImage
                          storagePath={photo.storage_path}
                          alt={photo.caption ?? "Foto de la galería"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={photo.url}
                          alt={photo.caption ?? "Foto de la galería"}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {selected && (
                        <span className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
                {galleryPhotos.length === 0 && (
                  <p className="col-span-full text-sm text-muted-foreground">
                    No hay fotos públicas con ese filtro.
                  </p>
                )}
              </div>
              {galleryPages > 1 && (
                <div className="flex items-center justify-between text-sm">
                  <button
                    type="button"
                    disabled={photoPage === 0}
                    onClick={() => setPhotoPage((page) => Math.max(0, page - 1))}
                    className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <span className="text-muted-foreground">
                    Página {photoPage + 1} de {galleryPages}
                  </span>
                  <button
                    type="button"
                    disabled={photoPage >= galleryPages - 1}
                    onClick={() => setPhotoPage((page) => Math.min(galleryPages - 1, page + 1))}
                    className="rounded-md border border-border px-3 py-1.5 disabled:opacity-40"
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </div>
          )}
        </fieldset>

        <div className="space-y-8">
          <fieldset>
            <legend className="text-sm font-semibold">Color de fondo</legend>
            <div className="mt-3 flex flex-wrap gap-3">
              {backgrounds.map(({ value, label, swatch }) => {
                const selected = settings.background === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => void save({ home_background: value })}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-sm font-medium transition ${
                      selected
                        ? "border-primary bg-secondary/50"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-10 w-14 rounded-md border border-border shadow-inner"
                      style={{ backgroundColor: swatch }}
                    />
                    {label}
                    {selected && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Los textos de la portada se adaptan al fondo claro u oscuro.
            </p>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">Datos públicos a mostrar</legend>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={settings.allTravelers}
                onChange={(event) =>
                  void save({
                    home_all_travelers: event.target.checked,
                    home_traveler_user_id: event.target.checked
                      ? settings.travelerUserId
                      : selectedTravelerId || null,
                  })
                }
              />
              Sumar los datos públicos de todos los viajeros
            </label>
            {!settings.allTravelers && (
              <label className="mt-3 block text-sm font-medium">
                Viajero
                <select
                  value={selectedTravelerId}
                  onChange={(event) =>
                    void save({ home_traveler_user_id: event.target.value || null })
                  }
                  className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {travelers.map((traveler) => (
                    <option key={traveler.id} value={traveler.id}>
                      {traveler.isAdmin
                        ? `${traveler.displayName} (${DEFAULT_TRAVELER_USERNAME}, administrador)`
                        : traveler.displayName}
                    </option>
                  ))}
                </select>
                <span className="mt-2 block font-normal text-muted-foreground">
                  Contadores y listas de favoritos mostrarán solo sus datos públicos.
                </span>
              </label>
            )}
          </fieldset>
        </div>
      </div>

      <fieldset className="mt-8">
        <legend className="text-sm font-semibold">Ciudades destacadas</legend>
        <p className="mt-2 text-sm text-muted-foreground">
          Las 4 ciudades de la sección «Ciudades destacadas» de la portada nueva, en este orden.
          Si eliges menos de 4, la portada completa el resto con las ciudades favoritas que tienen
          más lugares imprescindibles; sin ninguna elegida, se usa solo ese criterio.
        </p>
        <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {selectedFeaturedCities.map((city: any, index: number) => {
            const photoPath = featuredCityPhotos[city.id];
            return (
              <li key={city.id} className="overflow-hidden rounded-xl border border-border">
                {photoPath ? (
                  <HeicImage
                    storagePath={photoPath}
                    alt={city.name}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : city.cover_url && /^https?:\/\//i.test(city.cover_url) ? (
                  <img
                    src={city.cover_url}
                    alt={city.name}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : city.cover_url ? (
                  <HeicImage
                    storagePath={city.cover_url}
                    alt={city.name}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-secondary to-accent/40">
                    <MapPin className="h-8 w-8 text-primary/60" />
                  </div>
                )}
                <div className="flex items-center gap-1 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {index + 1}. {city.name}
                    {city.country ? (
                      <span className="font-normal text-muted-foreground"> · {city.country}</span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    aria-label={`Subir ${city.name}`}
                    disabled={index === 0}
                    onClick={() => {
                      const ids = [...settings.featuredCityIds];
                      [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
                      void save({ home_featured_city_ids: ids });
                    }}
                    className="rounded-md p-1.5 hover:bg-secondary disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Bajar ${city.name}`}
                    disabled={index === selectedFeaturedCities.length - 1}
                    onClick={() => {
                      const ids = [...settings.featuredCityIds];
                      [ids[index + 1], ids[index]] = [ids[index], ids[index + 1]];
                      void save({ home_featured_city_ids: ids });
                    }}
                    className="rounded-md p-1.5 hover:bg-secondary disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar ${city.name}`}
                    onClick={() =>
                      void save({
                        home_featured_city_ids: settings.featuredCityIds.filter(
                          (id) => id !== city.id,
                        ),
                      })
                    }
                    className="rounded-md p-1.5 hover:bg-secondary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
          {selectedFeaturedCities.length === 0 && (
            <li className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">
              Ninguna elegida: la portada mostrará las favoritas con más lugares imprescindibles.
            </li>
          )}
        </ol>
        {settings.featuredCityIds.length < 4 ? (
          <div className="mt-4 max-w-xl">
            <label className="block text-xs font-medium">
              Añadir ciudad ({settings.featuredCityIds.length}/4)
              <input
                type="search"
                value={featuredCitySearch}
                onChange={(event) => setFeaturedCitySearch(event.target.value)}
                placeholder="Buscar por ciudad o país"
                className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            {featuredCityTerm && (
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {featuredCityResults.map((city: any) => (
                  <li key={city.id}>
                    <button
                      type="button"
                      onClick={() => {
                        void save({
                          home_featured_city_ids: [...settings.featuredCityIds, city.id].slice(0, 4),
                        });
                        setFeaturedCitySearch("");
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-secondary/60"
                    >
                      <Plus className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 truncate">
                        {city.name}
                        {city.country ? (
                          <span className="text-muted-foreground"> · {city.country}</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
                {featuredCityResults.length === 0 && (
                  <li className="px-3 py-2 text-sm text-muted-foreground">
                    Sin ciudades públicas con ese nombre o país.
                  </li>
                )}
              </ul>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Ya hay 4 ciudades; quita una para poder añadir otra.
          </p>
        )}
      </fieldset>
    </section>
  );
}
