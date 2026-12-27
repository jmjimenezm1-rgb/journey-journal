import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Home } from "lucide-react";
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
  const { data: galleryPhotos = [] } = useQuery({
    queryKey: ["admin-home-gallery-photos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("photos")
        .select("id,storage_path,url,caption,site_name,city_name,created_at")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return data ?? [];
    },
  });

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
                  Elige abajo cualquier foto pública subida a la galería.
                </span>
              </span>
            </label>
          </div>
          {settings.heroSource === "gallery" && (
            <div className="mt-3 grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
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
                  No hay fotos públicas en la galería.
                </p>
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
    </section>
  );
}
