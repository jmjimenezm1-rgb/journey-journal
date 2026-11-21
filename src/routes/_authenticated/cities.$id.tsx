import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowLeft,
  Plus,
  Star,
  Trash2,
  Check,
  MapPin,
  Utensils,
  Hotel as HotelIcon,
  Landmark,
  Share2,
  Lock,
  Globe,
  Pencil,
  Globe2,
  ExternalLink,
  Phone,
  Link as LinkIcon,
  Camera as CameraIcon,
  Search,
  CalendarDays,
  Plane,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { ShareDialog } from "@/components/ShareDialog";
import { RELEVANCE_VALUES, RELEVANCE_LABEL_SINGULAR, groupByRelevance } from "@/lib/relevance";
import { GooglePlacePicker } from "@/components/GooglePlacePicker";
import type { PlaceSuggestion } from "@/lib/places.functions";
import { InstagramEmbeds } from "@/components/InstagramEmbeds";
import { HeicImage } from "@/components/HeicImage";
import { CityRoutesSection } from "@/components/city-routes/CityRoutesSection";
import { AIManagerProvider } from "@/lib/ai-manager/store";
import { Route as RouteIcon } from "lucide-react";
import { PlaceMediaPreview } from "@/components/PlaceMediaPreview";
import { MediaViewerDialog } from "@/components/MediaViewer";
import { resolveCopiedIds } from "@/lib/copied-media";
import { hasAiAccess } from "@/lib/ai-access";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/_authenticated/cities/$id")({
  head: () => ({ meta: [{ title: "Ciudad · Atlas" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    tab:
      s.tab === "restaurants" || s.tab === "hotels" || s.tab === "routes" || s.tab === "trips"
        ? s.tab
        : "places",
    newPlace: s.newPlace === true || s.newPlace === "true",
    aiRoute: s.aiRoute === true || s.aiRoute === "true",
  }),
  component: CityDetail,
});

const PLACE_CATS = [
  "monument",
  "museum",
  "viewpoint",
  "park",
  "beach",
  "market",
  "nightlife",
  "shop",
  "experience",
  "other",
] as const;
type PlaceCat = (typeof PLACE_CATS)[number];

function useUserId() {
  const { data } = useQuery({
    queryKey: ["user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  return data;
}

function Rating({ value, onChange }: { value: number | null; onChange?: (value: number) => void }) {
  const rating = Math.max(0, Math.min(5, Number(value) || 0));
  return (
    <span className="flex items-center gap-0.5 text-amber-accent">
      {Array.from({ length: 5 }).map((_, i) => {
        const star = i + 1;
        const icon = <Star className={`h-4 w-4 ${star <= rating ? "fill-current" : ""}`} />;
        return onChange ? (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            aria-label={`Valorar con ${star} ${star === 1 ? "estrella" : "estrellas"}`}
            title={`${star} ${star === 1 ? "estrella" : "estrellas"}`}
            className="rounded-sm p-0.5 transition hover:scale-110 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {icon}
          </button>
        ) : (
          <span key={star}>{icon}</span>
        );
      })}
    </span>
  );
}

function GoogleMeta({ item }: { item: any }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {typeof item.google_rating === "number" && (
        <span className="text-amber-accent">★ {Number(item.google_rating).toFixed(1)} Google</span>
      )}
      {item.phone && (
        <span className="inline-flex items-center gap-1">
          <Phone className="h-3 w-3" />
          {item.phone}
        </span>
      )}
      {item.website && (
        <a
          href={item.website}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <LinkIcon className="h-3 w-3" />
          web
        </a>
      )}
      {item.google_maps_url && (
        <a
          href={item.google_maps_url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ExternalLink className="h-3 w-3" />
          Google Maps
        </a>
      )}
    </div>
  );
}

type CitySiteOption = { id: string; name: string; site_type: "place" | "restaurant" | "hotel" };

function siteOptionValue(siteType: CitySiteOption["site_type"], id: string) {
  return `${siteType}:${id}`;
}

function parseSiteOption(value: string) {
  if (value === "none") return { site_type: null, site_id: null };
  const separator = value.indexOf(":");
  if (separator < 1) return { site_type: null, site_id: null };
  return { site_type: value.slice(0, separator), site_id: value.slice(separator + 1) };
}

function CitySiteOptions({ options }: { options: CitySiteOption[] }) {
  return (
    <>
      <optgroup label="Lugares">
        {options
          .filter((item) => item.site_type === "place")
          .map((item) => (
            <option
              key={siteOptionValue(item.site_type, item.id)}
              value={siteOptionValue(item.site_type, item.id)}
            >
              {item.name}
            </option>
          ))}
      </optgroup>
      <optgroup label="Restaurantes">
        {options
          .filter((item) => item.site_type === "restaurant")
          .map((item) => (
            <option
              key={siteOptionValue(item.site_type, item.id)}
              value={siteOptionValue(item.site_type, item.id)}
            >
              {item.name}
            </option>
          ))}
      </optgroup>
      <optgroup label="Hoteles">
        {options
          .filter((item) => item.site_type === "hotel")
          .map((item) => (
            <option
              key={siteOptionValue(item.site_type, item.id)}
              value={siteOptionValue(item.site_type, item.id)}
            >
              {item.name}
            </option>
          ))}
      </optgroup>
    </>
  );
}

function CityDetail() {
  const { id } = Route.useParams();
  const { tab, newPlace, aiRoute } = Route.useSearch();
  const initialRouteId = useMemo(
    () => (window.location.hash.startsWith("#route-") ? window.location.hash.slice(7) : null),
    [],
  );
  const qc = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editG, setEditG] = useState<PlaceSuggestion | null>(null);
  const { data: canUseAi = false } = useQuery({
    queryKey: ["can-use-ai"],
    queryFn: hasAiAccess,
  });

  const { data: city } = useQuery({
    queryKey: ["city", id],
    queryFn: async () =>
      (await supabase.from("cities").select("id,user_id,name,country,description,best_season,currency,language,recommended_days,cover_url,relevance,visibility,created_at,copied_from_city_id,lat,lng,address,climate,cost_level,google_maps_url,google_place_id,google_rating,phone,website,dias").eq("id", id).maybeSingle()).data,
  });

  const { data: photos } = useQuery({
    queryKey: ["city-photos", id],
    queryFn: async () => {
      const cityIds = await resolveCopiedIds("cities", id, "copied_from_city_id");
      return (
        (
          await supabase
            .from("photos")
            .select("id,storage_path,url,caption,category,city_id,trip_id,site_id,site_name,site_type,created_at,taken_at,is_cover,is_favorite,visibility")
            .in("city_id", cityIds)
            .order("is_cover", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(24)
        ).data ?? []
      );
    },
  });
  const { data: citySites = [] } = useQuery<CitySiteOption[]>({
    queryKey: ["city-sites-for-media", id],
    queryFn: async () => {
      const [places, restaurants, hotels] = await Promise.all([
        supabase.from("places").select("id,name").eq("city_id", id).order("name"),
        supabase.from("restaurants").select("id,name").eq("city_id", id).order("name"),
        supabase.from("hotels").select("id,name").eq("city_id", id).order("name"),
      ]);
      const failed = [places, restaurants, hotels].find((result) => result.error);
      if (failed?.error) throw failed.error;
      return [
        ...(places.data ?? []).map((item) => ({ ...item, site_type: "place" as const })),
        ...(restaurants.data ?? []).map((item) => ({ ...item, site_type: "restaurant" as const })),
        ...(hotels.data ?? []).map((item) => ({ ...item, site_type: "hotel" as const })),
      ];
    },
  });
  const { data: placeMediaSettings } = useQuery({
    queryKey: ["place-media-settings"],
    queryFn: async () =>
      (
        await (supabase.from("home_media_settings") as any)
          .select("show_place_photos,show_place_posts")
          .eq("id", true)
          .maybeSingle()
      ).data,
  });

  if (!city) return <p>Cargando…</p>;

  const cover = (photos ?? []).find((p: any) => p.is_cover) ?? null;
  const cityBias =
    city.lat != null && city.lng != null ? { lat: Number(city.lat), lng: Number(city.lng) } : null;

  const toggleVisibility = async () => {
    const next = city.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("cities").update({ visibility: next }).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success(next === "public" ? "Ciudad pública" : "Ciudad privada");
      qc.invalidateQueries({ queryKey: ["city", id] });
      qc.invalidateQueries({ queryKey: ["cities"] });
    }
  };

  const handleEdit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload: any = {
      name: String(fd.get("name") || "").slice(0, 120),
      country: String(fd.get("country") || "").slice(0, 80),
      description: String(fd.get("description") || "").slice(0, 2000) || null,
      best_season: String(fd.get("best_season") || "").slice(0, 80) || null,
      climate: String(fd.get("climate") || "").slice(0, 80) || null,
      language: String(fd.get("language") || "").slice(0, 80) || null,
      currency: String(fd.get("currency") || "").slice(0, 40) || null,
      cost_level: String(fd.get("cost_level") || "").slice(0, 40) || null,
      recommended_days: fd.get("recommended_days") ? Number(fd.get("recommended_days")) : null,
      dias: String(fd.get("dias") ?? "") !== "" ? Number(fd.get("dias")) : null,
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      cover_url: String(fd.get("cover_url") || "").slice(0, 500) || null,
    };
    if (editG) {
      payload.lat = editG.lat;
      payload.lng = editG.lng;
      payload.address = editG.address;
      payload.google_place_id = editG.id;
      payload.google_maps_url = editG.googleMapsUri;
      payload.google_rating = editG.rating;
    }
    const { error } = await supabase.from("cities").update(payload).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Ciudad actualizada");
      qc.invalidateQueries({ queryKey: ["city", id] });
      qc.invalidateQueries({ queryKey: ["cities"] });
      qc.invalidateQueries({ queryKey: ["cities-map"] });
      setEditOpen(false);
      setEditG(null);
    }
  };

  const handleDelete = async () => {
    if (!confirm("¿Eliminar esta ciudad y todo su contenido?")) return;
    const { error } = await supabase.from("cities").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Ciudad eliminada");
      window.location.href = "/cities";
    }
  };

  const toggleCover = async (photo: any) => {
    if (photo.is_cover) {
      await supabase.from("photos").update({ is_cover: false }).eq("id", photo.id);
      toast.success("Portada quitada");
    } else {
      await supabase
        .from("photos")
        .update({ is_cover: false })
        .eq("city_id", id)
        .eq("is_cover", true);
      const { error } = await supabase.from("photos").update({ is_cover: true }).eq("id", photo.id);
      if (error) return toast.error(error.message);
      toast.success("Portada de la ciudad actualizada");
    }
    qc.invalidateQueries({ queryKey: ["city-photos", id] });
  };

  const assignPhotoPlace = async (photoId: string, siteValue: string) => {
    const { site_type, site_id } = parseSiteOption(siteValue);
    const { error } = await supabase
      .from("photos")
      .update({
        site_type,
        site_id,
      })
      .eq("id", photoId);
    if (error) toast.error(error.message);
    else {
      toast.success(siteValue === "none" ? "Lugar quitado" : "Foto asignada");
      qc.invalidateQueries({ queryKey: ["city-photos", id] });
      qc.invalidateQueries({ queryKey: ["place-media-preview"] });
    }
  };

  return (
    <div className="space-y-8">
      <Link
        to="/cities"
        search={{ new: false, trip: undefined } as any}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Volver a ciudades
      </Link>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
        {(cover || city.cover_url) && (
          <div className="relative aspect-[21/9] bg-secondary">
            {cover ? (
              <HeicImage
                storagePath={cover.storage_path}
                alt={city.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <img src={city.cover_url!} alt={city.name} className="h-full w-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink/60 to-transparent" />
          </div>
        )}
        <div className="flex items-start justify-between gap-3 p-8">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-primary">{city.country}</p>
            <h1 className="mt-2 font-display text-4xl font-bold">{city.name}</h1>
            {city.description && (
              <p className="mt-3 max-w-2xl text-foreground/80">{city.description}</p>
            )}
            {city.address && (
              <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" />
                {city.address}
              </p>
            )}
            <GoogleMeta item={city} />
          </div>
          <div className="flex flex-col gap-2">
            {canUseAi && (
              <Button asChild variant="outline" size="sm" aria-label="Consultar IA" title="Consultar IA">
                <Link to="/consulta/$ciudad" params={{ ciudad: `${city.name}, ${city.country}` }}>
                  <Search className="h-4 w-4" /> <span className="hidden sm:inline">Consultar IA</span>
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm" aria-label="Ver en mapa" title="Ver en mapa">
              <Link to="/map" search={{ trip: undefined, city: id } as any}>
                <Globe2 className="h-4 w-4" /> <span className="hidden sm:inline">Ver en mapa</span>
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)} aria-label="Editar" title="Editar">
              <Pencil className="h-4 w-4" /> <span className="hidden sm:inline">Editar</span>
            </Button>
            <Button variant="outline" size="sm" onClick={toggleVisibility} aria-label={city.visibility === "public" ? "Pública" : "Privada"} title={city.visibility === "public" ? "Pública" : "Privada"}>
              {city.visibility === "public" ? (
                <Globe className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}<span className="hidden sm:inline">{city.visibility === "public" ? "Pública" : "Privada"}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShareOpen(true)} aria-label="Compartir" title="Compartir">
              <Share2 className="h-4 w-4" /> <span className="hidden sm:inline">Compartir</span>
            </Button>
            <Button variant="outline" size="sm" onClick={handleDelete} className="text-destructive" aria-label="Eliminar" title="Eliminar">
              <Trash2 className="h-4 w-4" /> <span className="hidden sm:inline">Eliminar</span>
            </Button>
          </div>
        </div>
      </div>

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        resourceType="city"
        resourceId={id}
        ownerUserId={city.user_id}
      />

      <Dialog
        open={editOpen}
        onOpenChange={(o) => {
          setEditOpen(o);
          if (!o) setEditG(null);
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Editar ciudad</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <GooglePlacePicker
              label="Actualizar ubicación desde Google Maps"
              placeholder="Buscar ciudad…"
              onSelect={setEditG}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Nombre</Label>
                <Input name="name" required maxLength={120} defaultValue={city.name ?? ""} />
              </div>
              <div>
                <Label>País</Label>
                <Input name="country" required maxLength={80} defaultValue={city.country ?? ""} />
              </div>
            </div>
            <div>
              <Label>Descripción</Label>
              <Textarea
                name="description"
                rows={3}
                maxLength={2000}
                defaultValue={city.description ?? ""}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div>
                <Label>Mejor época</Label>
                <Input name="best_season" maxLength={80} defaultValue={city.best_season ?? ""} />
              </div>
              <div>
                <Label>Clima</Label>
                <Input name="climate" maxLength={80} defaultValue={city.climate ?? ""} />
              </div>
              <div>
                <Label>Idioma</Label>
                <Input name="language" maxLength={80} defaultValue={city.language ?? ""} />
              </div>
              <div>
                <Label>Moneda</Label>
                <Input name="currency" maxLength={40} defaultValue={city.currency ?? ""} />
              </div>
              <div>
                <Label>Coste</Label>
                <Input name="cost_level" maxLength={40} defaultValue={city.cost_level ?? ""} />
              </div>
              <div>
                <Label>Días recomendados</Label>
                <Input
                  name="recommended_days"
                  type="number"
                  min="1"
                  max="365"
                  defaultValue={city.recommended_days ?? ""}
                />
              </div>
              <div>
                <Label>Días (vividos/estancia)</Label>
                <Input
                  name="dias"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={(city as any).dias ?? ""}
                />
              </div>
            </div>
            <div>
              <Label>URL de portada (opcional)</Label>
              <Input
                name="cover_url"
                type="url"
                maxLength={500}
                defaultValue={city.cover_url ?? ""}
                placeholder="https://…"
              />
            </div>
            <div>
              <Label>Categoría</Label>
              <select
                name="relevance"
                defaultValue={(city as any).relevance ?? "otros"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {RELEVANCE_VALUES.map((v) => (
                  <option key={v} value={v}>
                    {RELEVANCE_LABEL_SINGULAR[v]}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" className="w-full">
              Guardar cambios
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Tabs defaultValue={tab}>
        <TabsList className="w-full justify-start gap-0.5 overflow-x-auto px-1">
          <TabsTrigger
            value="places"
            aria-label="Lugares"
            title="Lugares"
            className="gap-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            <Landmark className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Lugares</span>
          </TabsTrigger>
          <TabsTrigger
            value="restaurants"
            aria-label="Restaurantes"
            title="Restaurantes"
            className="gap-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            <Utensils className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Restaurantes</span>
          </TabsTrigger>
          <TabsTrigger
            value="hotels"
            aria-label="Hoteles"
            title="Hoteles"
            className="gap-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            <HotelIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Hoteles</span>
          </TabsTrigger>
          <TabsTrigger
            value="routes"
            aria-label="Rutas"
            title="Rutas"
            className="gap-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            <RouteIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Rutas</span>
          </TabsTrigger>
          <TabsTrigger
            value="trips"
            aria-label="Viajes"
            title="Viajes"
            className="gap-1 px-2 text-xs sm:px-3 sm:text-sm"
          >
            <Plane className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Viajes</span>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="places" className="mt-6">
          <PlacesSection
            cityId={id}
            bias={cityBias}
            initialOpen={newPlace}
            showPhotos={placeMediaSettings?.show_place_photos !== false}
            showPosts={placeMediaSettings?.show_place_posts !== false}
          />
        </TabsContent>
        <TabsContent value="restaurants" className="mt-6">
          <RestaurantsSection cityId={id} bias={cityBias} />
        </TabsContent>
        <TabsContent value="hotels" className="mt-6">
          <HotelsSection cityId={id} bias={cityBias} />
        </TabsContent>
        <TabsContent value="routes" className="mt-6">
          <AIManagerProvider>
            <CityRoutesSection
              cityId={id}
              cityName={city.name}
              country={city.country}
              canEdit={true}
              canUseAi={canUseAi}
              initialRouteId={initialRouteId}
              initialAiOpen={canUseAi && aiRoute}
            />
          </AIManagerProvider>
        </TabsContent>
        <TabsContent value="trips" className="mt-6">
          <CityTripsSection cityId={id} />
        </TabsContent>
      </Tabs>

      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            Fotografías
            <button
              type="button"
              onClick={() => setPhotosOpen((open) => !open)}
              aria-expanded={photosOpen}
              aria-label={photosOpen ? "Ocultar fotografías" : "Mostrar fotografías"}
              title={photosOpen ? "Ocultar fotografías" : "Mostrar fotografías"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-card text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${photosOpen ? "rotate-180" : ""}`}
              />
            </button>
          </h2>
          <Link
            to="/gallery"
            search={
              { trip: undefined, city: id, site: undefined, upload: true, instagram: false } as any
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-2 text-sm text-primary transition hover:bg-muted"
          >
            <CameraIcon className="h-4 w-4" /> Añadir fotos
          </Link>
        </div>
        {photosOpen &&
          (() => {
            const gridPhotos = (photos ?? []).filter((p: any) => !p.is_cover);
            return gridPhotos.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
                {gridPhotos.map((p: any) => (
                  <div
                    key={p.id}
                    className="group relative aspect-square overflow-hidden rounded-lg bg-secondary"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPhotoId(p.id)}
                      className="h-full w-full focus:outline-none focus:ring-2 focus:ring-ring"
                      aria-label="Ampliar fotografía"
                    >
                      <HeicImage
                        storagePath={p.storage_path}
                        alt={p.caption ?? ""}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    {p.city_id === id && (
                      <button
                        type="button"
                        onClick={() => toggleCover(p)}
                        title={p.is_cover ? "Portada" : "Marcar como portada"}
                        className="absolute right-2 top-2 rounded-full bg-background/80 p-1.5 shadow-soft backdrop-blur hover:bg-background"
                      >
                        <Star
                          className={`h-4 w-4 ${p.is_cover ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground"}`}
                        />
                      </button>
                    )}
                    {p.is_cover && (
                      <span className="absolute bottom-2 left-2 rounded-full bg-background/80 px-2 py-0.5 text-[10px] font-medium backdrop-blur">
                        Portada
                      </span>
                    )}
                    <select
                      value={
                        p.site_type && p.site_id ? siteOptionValue(p.site_type, p.site_id) : "none"
                      }
                      onChange={(event) => void assignPhotoPlace(p.id, event.target.value)}
                      onClick={(event) => event.stopPropagation()}
                      className="absolute bottom-2 right-2 max-w-[calc(100%-1rem)] rounded-md bg-background/90 px-2 py-1 text-[10px] shadow-soft backdrop-blur"
                      aria-label="Asignar foto a un lugar"
                    >
                      <option value="none">Sin lugar</option>
                      <CitySiteOptions options={citySites} />
                    </select>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Aún no hay fotografías.{" "}
                <Link
                  to="/gallery"
                  search={{ trip: undefined, city: id, site: undefined, upload: true } as any}
                  className="text-primary hover:underline"
                >
                  Sube algunas →
                </Link>
              </p>
            );
          })()}
      </section>

      <MediaViewerDialog
        items={(photos ?? [])
          .filter((p: any) => !p.is_cover)
          .map((p: any) => ({
            id: p.id,
            kind: "photo" as const,
            storage_path: p.storage_path,
            caption: p.caption,
          }))}
        selectedId={selectedPhotoId}
        open={Boolean(selectedPhotoId)}
        onOpenChange={(open) => {
          if (!open) setSelectedPhotoId(null);
        }}
      />

      <InstagramEmbeds
        cityId={id}
        sourceCityId={(city as any)?.copied_from_city_id}
        canEdit={true}
        collapsible
        defaultOpen={false}
      />
    </div>
  );
}

function CityTripsSection({ cityId }: { cityId: string }) {
  const { data: trips, isLoading } = useQuery({
    queryKey: ["city-trips", cityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trip_cities")
        .select("trip_id, trips:trip_id(id,name,start_date,end_date,description)")
        .eq("city_id", cityId)
        .order("position", { ascending: true });

      if (error) throw error;
      return (data ?? []).map((row: any) => row.trips).filter(Boolean) as Array<{
        id: string;
        name: string;
        start_date: string | null;
        end_date: string | null;
        description: string | null;
      }>;
    },
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Cargando viajes.</p>;
  if (!trips?.length)
    return <EmptyState text="Esta ciudad aún no está incluida en ningún viaje." />;

  const formatYear = (startDate: string | null, endDate: string | null) => {
    const date = startDate || endDate;
    if (!date) return null;
    const year = new Date(date).getFullYear();
    return Number.isNaN(year) ? null : year;
  };

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {trips.map((trip) => {
        const year = formatYear(trip.start_date, trip.end_date);
        return (
          <article
            key={trip.id}
            className="rounded-xl border border-border bg-card p-5 shadow-soft"
          >
            <div className="flex items-start gap-3">
              <RouteIcon className="mt-1 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <Link
                  to="/trips/$id"
                  params={{ id: trip.id }}
                  className="font-display text-lg font-semibold hover:text-primary hover:underline"
                >
                  {trip.name}
                </Link>
                {year && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {year}
                  </p>
                )}
                {trip.description && (
                  <p className="mt-3 text-sm text-foreground/80">{trip.description}</p>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function ItemDialog({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// ---------- PLACES ----------
function PlacesSection({
  cityId,
  bias,
  initialOpen = false,
  showPhotos,
  showPosts,
}: {
  cityId: string;
  bias: { lat: number; lng: number } | null;
  initialOpen?: boolean;
  showPhotos: boolean;
  showPosts: boolean;
}) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(initialOpen);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ imprescindible: true });
  useEffect(() => {
    if (initialOpen) setOpen(true);
  }, [initialOpen]);
  const { data: items } = useQuery({
    queryKey: ["places", cityId],
    queryFn: async () =>
      (
        await supabase
          .from("places")
          .select("*")
          .eq("city_id", cityId)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });
  const { data: placePhotoIds = new Set<string>() } = useQuery({
    queryKey: ["place-photo-ids", cityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("photos")
        .select("site_id")
        .eq("site_type", "place")
        .eq("city_id", cityId)
        .not("site_id", "is", null);
      if (error) throw error;
      return new Set(
        (data ?? [])
          .map((photo) => photo.site_id)
          .filter((siteId): siteId is string => Boolean(siteId)),
      );
    },
  });

  const del = async (pid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("places").delete().eq("id", pid);
    qc.invalidateQueries({ queryKey: ["places", cityId] });
  };
  const toggleVisited = async (p: any) => {
    await supabase.from("places").update({ visited: !p.visited }).eq("id", p.id);
    qc.invalidateQueries({ queryKey: ["places", cityId] });
  };
  const toggleVisibility = async (place: any) => {
    const next = place.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("places").update({ visibility: next }).eq("id", place.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["places", cityId] });
  };
  const updateRating = async (place: any, rating: number) => {
    const { error } = await supabase.from("places").update({ rating }).eq("id", place.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["places", cityId] });
  };
  const groups = groupByRelevance((items ?? []) as any[]).map((group) => ({
    ...group,
    items: group.items
      .map((item: any, index: number) => ({ item, index }))
      .sort(
        (a, b) =>
          Number(placePhotoIds.has(b.item.id)) - Number(placePhotoIds.has(a.item.id)) ||
          a.index - b.index,
      )
      .map(({ item }) => item),
  }));

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Nuevo lugar
        </Button>
      </div>
      <ItemDialog open={open} onOpenChange={setOpen} title="Nuevo lugar imprescindible">
        <PlaceForm
          cityId={cityId}
          userId={userId}
          bias={bias}
          onDone={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["places", cityId] });
            qc.invalidateQueries({ queryKey: ["places-map"] });
          }}
        />
      </ItemDialog>
      <ItemDialog
        open={!!editItem}
        onOpenChange={(v) => !v && setEditItem(null)}
        title="Editar lugar"
      >
        {editItem && (
          <PlaceForm
            cityId={cityId}
            userId={userId}
            bias={bias}
            item={editItem}
            onDone={() => {
              setEditItem(null);
              qc.invalidateQueries({ queryKey: ["places", cityId] });
              qc.invalidateQueries({ queryKey: ["places-map"] });
            }}
          />
        )}
      </ItemDialog>
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groups.map((group) => {
            const groupOpen = openGroups[group.key] ?? group.key === groups[0]?.key;
            return (
              <div key={group.key}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenGroups((current) => ({ ...current, [group.key]: !current[group.key] }))
                    }
                    aria-expanded={groupOpen}
                    aria-label={`${groupOpen ? "Ocultar" : "Mostrar"} lugares de ${group.label}`}
                    title={groupOpen ? "Ocultar lugares" : "Mostrar lugares"}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-input bg-card text-lg leading-none text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <Plus
                      className={`h-4 w-4 transition-transform ${groupOpen ? "rotate-45" : ""}`}
                    />
                  </button>
                </div>
                {groupOpen && (
                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    {group.items.map((p: any) => (
                      <article
                        key={p.id}
                        className="rounded-xl border border-border bg-card p-5 shadow-soft"
                      >
                        <PlaceMediaPreview
                          placeId={p.id}
                          sourcePlaceId={p.copied_from_place_id}
                          showPhotos={showPhotos}
                          showPosts={showPosts}
                        />
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              to="/essential-places"
                              search={{ placeId: p.id, cityId }}
                              className="font-display text-lg font-semibold text-primary hover:underline"
                            >
                              {p.name}
                            </Link>
                            <p className="text-xs uppercase tracking-wider text-muted-foreground">
                              {p.category}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void toggleVisibility(p)}
                              title={
                                p.visibility === "public"
                                  ? "Público: hacer privado"
                                  : "Privado: hacer público"
                              }
                              aria-label={
                                p.visibility === "public"
                                  ? "Público: hacer privado"
                                  : "Privado: hacer público"
                              }
                              className="rounded-md p-1 text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
                            >
                              {p.visibility === "public" ? (
                                <Globe className="h-4 w-4" />
                              ) : (
                                <Lock className="h-4 w-4" />
                              )}
                            </button>
                            <Rating
                              value={p.rating}
                              onChange={(rating) => void updateRating(p, rating)}
                            />
                          </div>
                        </div>
                        {p.description && (
                          <p className="mt-2 text-sm text-foreground/80">{p.description}</p>
                        )}
                        {p.address && (
                          <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" />
                            {p.address}
                          </p>
                        )}
                        <GoogleMeta item={p} />
                        <div className="mt-3 flex items-center justify-between">
                          <Button
                            size="sm"
                            variant={p.visited ? "secondary" : "outline"}
                            onClick={() => toggleVisited(p)}
                          >
                            <Check className="h-3.5 w-3.5" /> {p.visited ? "Visitado" : "Pendiente"}
                          </Button>
                          <div className="flex gap-1">
                            <SitePhotosLink cityId={cityId} kind="place" id={p.id} />
                            <Button size="sm" variant="ghost" onClick={() => setEditItem(p)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => del(p.id)}
                              className="text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState text="Aún no hay lugares para esta ciudad." />
      )}
    </div>
  );
}

function PlaceForm({
  cityId,
  userId,
  bias,
  item,
  onDone,
}: {
  cityId: string;
  userId: string | null | undefined;
  bias: any;
  item?: any;
  onDone: () => void;
}) {
  const [g, setG] = useState<PlaceSuggestion | null>(null);
  const initial = useMemo(() => item ?? {}, [item]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const base: any = {
      name: String(fd.get("name") || "").slice(0, 160),
      category: String(fd.get("category") || "other") as PlaceCat,
      description: String(fd.get("description") || "").slice(0, 1000) || null,
      address: String(fd.get("address") || "").slice(0, 240) || null,
      lat: fd.get("lat") ? Number(fd.get("lat")) : null,
      lng: fd.get("lng") ? Number(fd.get("lng")) : null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      visited: fd.get("visited") === "on",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      phone: String(fd.get("phone") || "").slice(0, 60) || null,
      website: String(fd.get("website") || "").slice(0, 500) || null,
    };
    if (g) {
      base.lat = g.lat;
      base.lng = g.lng;
      base.address = g.address;
      base.google_place_id = g.id;
      base.google_maps_url = g.googleMapsUri;
      base.google_rating = g.rating;
      base.phone = g.phone ?? base.phone;
      base.website = g.website ?? base.website;
    }
    const { error } = item
      ? await supabase.from("places").update(base).eq("id", item.id)
      : await supabase
          .from("places")
          .insert({ user_id: userId, city_id: cityId, visibility: "public", ...base });
    if (error) toast.error(error.message);
    else {
      toast.success(item ? "Actualizado" : "Añadido");
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <GooglePlacePicker
        bias={bias}
        label="Buscar en Google Maps"
        onSelect={(p) => {
          setG(p);
          const set = (n: string, v: string | number | null | undefined) => {
            const el = document.querySelector<HTMLInputElement>(`[name="${n}"]`);
            if (el && v != null && v !== "") el.value = String(v);
          };
          set("name", p.name);
          set("address", p.address ?? "");
          set("lat", p.lat ?? "");
          set("lng", p.lng ?? "");
          set("phone", p.phone ?? "");
          set("website", p.website ?? "");
        }}
      />
      <div>
        <Label>Nombre</Label>
        <Input name="name" required maxLength={160} defaultValue={initial.name ?? ""} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Categoría</Label>
          <select
            name="category"
            defaultValue={initial.category ?? "other"}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            {PLACE_CATS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label>Valoración (0-5)</Label>
          <Input name="rating" type="number" min={0} max={5} defaultValue={initial.rating ?? ""} />
        </div>
      </div>
      <div>
        <Label>Relevancia</Label>
        <select
          name="relevance"
          defaultValue={initial.relevance ?? "otros"}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {RELEVANCE_VALUES.map((v) => (
            <option key={v} value={v}>
              {RELEVANCE_LABEL_SINGULAR[v]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label>Dirección</Label>
        <Input name="address" maxLength={240} defaultValue={initial.address ?? ""} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Latitud</Label>
          <Input name="lat" type="number" step="any" defaultValue={initial.lat ?? ""} />
        </div>
        <div>
          <Label>Longitud</Label>
          <Input name="lng" type="number" step="any" defaultValue={initial.lng ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Teléfono</Label>
          <Input name="phone" maxLength={60} defaultValue={initial.phone ?? ""} />
        </div>
        <div>
          <Label>Web</Label>
          <Input name="website" type="url" maxLength={500} defaultValue={initial.website ?? ""} />
        </div>
      </div>
      <div>
        <Label>Descripción</Label>
        <Textarea
          name="description"
          rows={3}
          maxLength={1000}
          defaultValue={initial.description ?? ""}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="visited" defaultChecked={!!initial.visited} /> Ya visitado
      </label>
      <Button type="submit" className="w-full">
        Guardar
      </Button>
    </form>
  );
}

// ---------- RESTAURANTS ----------
function SiteDetailDialog({
  site,
  siteType,
  open,
  onOpenChange,
}: {
  site: any | null;
  siteType: "restaurant" | "hotel";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [mediaId, setMediaId] = useState<string | null>(null);
  const { data: media = [] } = useQuery({
    queryKey: ["city-site-detail-media", siteType, site?.id],
    enabled: Boolean(site?.id && open),
    queryFn: async () => {
      const [photos, posts] = await Promise.all([
        supabase
          .from("photos")
          .select("id,storage_path,caption,created_at,is_favorite")
          .eq("site_type", siteType)
          .eq("site_id", site.id)
          .order("is_favorite", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("instagram_embeds")
          .select("id,url,caption,created_at,is_favorite")
          .eq("site_type", siteType)
          .eq("site_id", site.id)
          .order("is_favorite", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (photos.error) throw photos.error;
      if (posts.error) throw posts.error;
      return [
        ...(photos.data ?? []).map((item) => ({ ...item, kind: "photo" as const })),
        ...(posts.data ?? []).map((item) => ({ ...item, kind: "instagram" as const })),
      ].sort(
        (a, b) =>
          Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite)) ||
          String(b.created_at).localeCompare(String(a.created_at)),
      );
    },
  });
  const title = siteType === "restaurant" ? "Restaurante" : "Hotel";
  const viewerItems = media.map((item: any) => ({
    id: item.id,
    kind: item.kind,
    storage_path: item.storage_path,
    url: item.url,
    caption: item.caption,
  }));

  useEffect(() => {
    if (open) setMediaId(null);
  }, [open, site?.id]);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-3xl">{site?.name}</DialogTitle>
          </DialogHeader>
          {site && (
            <div className="space-y-4">
              <p className="text-sm uppercase tracking-wider text-primary">{title}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Rating value={site.rating} />
                <span className="text-sm text-muted-foreground">
                  {site.visited ? "Visitado" : "Pendiente"}
                </span>
              </div>
              {site.address && (
                <p className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4" />
                  {site.address}
                </p>
              )}
              {siteType === "restaurant" && (site.cuisine || site.price_level) && (
                <p className="text-sm text-muted-foreground">
                  {[site.cuisine, site.price_level].filter(Boolean).join(" · ")}
                </p>
              )}
              {site.notes && <p className="leading-relaxed text-foreground/85">{site.notes}</p>}
              <GoogleMeta item={site} />
              {media.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {media.map((item: any) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMediaId(item.id)}
                      className="overflow-hidden rounded-lg border border-border bg-secondary text-left focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      {item.kind === "photo" ? (
                        <HeicImage
                          storagePath={item.storage_path}
                          alt={item.caption ?? site.name}
                          className="h-36 w-full object-cover"
                        />
                      ) : (
                        <iframe
                          src={`${String(item.url).replace(/\/$/, "")}/embed`}
                          title={item.caption ?? site.name}
                          loading="lazy"
                          scrolling="no"
                          className="pointer-events-none h-36 w-full border-0 bg-white"
                        />
                      )}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {site.website && (
                  <Button asChild variant="outline" size="sm">
                    <a href={site.website} target="_blank" rel="noreferrer">
                      <LinkIcon className="h-4 w-4" /> Sitio web
                    </a>
                  </Button>
                )}
                {site.google_maps_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={site.google_maps_url} target="_blank" rel="noreferrer">
                      <ExternalLink className="h-4 w-4" /> Google Maps
                    </a>
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <MediaViewerDialog
        items={viewerItems}
        selectedId={mediaId}
        open={Boolean(mediaId)}
        onOpenChange={(value) => {
          if (!value) setMediaId(null);
        }}
      />
    </>
  );
}

function RestaurantsSection({ cityId, bias }: { cityId: string; bias: any }) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [detailItem, setDetailItem] = useState<any | null>(null);
  const { data: items } = useQuery({
    queryKey: ["restaurants", cityId],
    queryFn: async () =>
      (
        await supabase
          .from("restaurants")
          .select("*")
          .eq("city_id", cityId)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });
  const updateRating = async (restaurant: any, rating: number) => {
    const { error } = await supabase.from("restaurants").update({ rating }).eq("id", restaurant.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
  };
  const toggleVisited = async (restaurant: any) => {
    const { error } = await supabase
      .from("restaurants")
      .update({ visited: !restaurant.visited })
      .eq("id", restaurant.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
  };
  const toggleVisibility = async (restaurant: any) => {
    const next = restaurant.visibility === "public" ? "private" : "public";
    const { error } = await supabase
      .from("restaurants")
      .update({ visibility: next })
      .eq("id", restaurant.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
  };
  const del = async (rid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("restaurants").delete().eq("id", rid);
    qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Nuevo restaurante
        </Button>
      </div>
      <ItemDialog open={open} onOpenChange={setOpen} title="Nuevo restaurante">
        <RestaurantForm
          cityId={cityId}
          userId={userId}
          bias={bias}
          onDone={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
          }}
        />
      </ItemDialog>
      <ItemDialog
        open={!!editItem}
        onOpenChange={(v) => !v && setEditItem(null)}
        title="Editar restaurante"
      >
        {editItem && (
          <RestaurantForm
            cityId={cityId}
            userId={userId}
            bias={bias}
            item={editItem}
            onDone={() => {
              setEditItem(null);
              qc.invalidateQueries({ queryKey: ["restaurants", cityId] });
            }}
          />
        )}
      </ItemDialog>
      {detailItem && (
        <EssentialPlacesPage
          publicMode={false}
          initialPlaceId={detailItem.id}
          initialCityId={cityId}
          initialSiteType="restaurant"
          onInitialClose={() => setDetailItem(null)}
        />
      )}
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groupByRelevance(items as any[]).map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((r: any) => (
                  <article
                    key={r.id}
                    className="rounded-xl border border-border bg-card p-5 shadow-soft"
                  >
                    <PlaceMediaPreview
                      placeId={r.id}
                      siteType="restaurant"
                      showPhotos={true}
                      showPosts={true}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setDetailItem(r)}
                          className="text-left font-display text-lg font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {r.name}
                        </button>
                        <p className="text-xs text-muted-foreground">
                          {[r.cuisine, r.price_level].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void toggleVisibility(r)}
                          title={
                            r.visibility === "public"
                              ? "Público: hacer privado"
                              : "Privado: hacer público"
                          }
                          aria-label={
                            r.visibility === "public"
                              ? "Público: hacer privado"
                              : "Privado: hacer público"
                          }
                          className="rounded-md p-1 text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {r.visibility === "public" ? (
                            <Globe className="h-4 w-4" />
                          ) : (
                            <Lock className="h-4 w-4" />
                          )}
                        </button>
                        <Rating
                          value={r.rating}
                          onChange={(rating) => void updateRating(r, rating)}
                        />
                      </div>
                    </div>
                    {r.notes && <p className="mt-2 text-sm text-foreground/80">{r.notes}</p>}
                    {r.address && (
                      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {r.address}
                      </p>
                    )}
                    <GoogleMeta item={r} />
                    <div className="mt-3 flex items-center justify-between gap-1">
                      <Button
                        size="sm"
                        variant={r.visited ? "secondary" : "outline"}
                        onClick={() => void toggleVisited(r)}
                      >
                        <Utensils className="h-3.5 w-3.5" />{" "}
                        {r.visited ? "Aquí comimos" : "No visitados"}
                      </Button>
                      <div className="flex gap-1">
                        <SitePhotosLink cityId={cityId} kind="restaurant" id={r.id} />
                        <Button size="sm" variant="ghost" onClick={() => setEditItem(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => del(r.id)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState text="Aún no hay restaurantes." />
      )}
    </div>
  );
}

function RestaurantForm({
  cityId,
  userId,
  bias,
  item,
  onDone,
}: {
  cityId: string;
  userId: string | null | undefined;
  bias: any;
  item?: any;
  onDone: () => void;
}) {
  const [g, setG] = useState<PlaceSuggestion | null>(null);
  const initial = item ?? {};
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const base: any = {
      name: String(fd.get("name") || "").slice(0, 160),
      cuisine: String(fd.get("cuisine") || "").slice(0, 80) || null,
      price_level: String(fd.get("price_level") || "").slice(0, 20) || null,
      address: String(fd.get("address") || "").slice(0, 240) || null,
      lat: fd.get("lat") ? Number(fd.get("lat")) : null,
      lng: fd.get("lng") ? Number(fd.get("lng")) : null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      notes: String(fd.get("notes") || "").slice(0, 1000) || null,
      visited: fd.get("visited") === "on",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      phone: String(fd.get("phone") || "").slice(0, 60) || null,
      website: String(fd.get("website") || "").slice(0, 500) || null,
    };
    if (g) {
      base.lat = g.lat;
      base.lng = g.lng;
      base.address = g.address;
      base.google_place_id = g.id;
      base.google_maps_url = g.googleMapsUri;
      base.google_rating = g.rating;
      base.phone = g.phone ?? base.phone;
      base.website = g.website ?? base.website;
    }
    const { error } = item
      ? await supabase.from("restaurants").update(base).eq("id", item.id)
      : await supabase
          .from("restaurants")
          .insert({ user_id: userId, city_id: cityId, visibility: "public", ...base });
    if (error) toast.error(error.message);
    else {
      toast.success(item ? "Actualizado" : "Añadido");
      onDone();
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <GooglePlacePicker
        bias={bias}
        label="Buscar restaurante en Google Maps"
        onSelect={(p) => {
          setG(p);
          const set = (n: string, v: any) => {
            const el = document.querySelector<HTMLInputElement>(`[name="${n}"]`);
            if (el && v != null && v !== "") el.value = String(v);
          };
          set("name", p.name);
          set("address", p.address ?? "");
          set("lat", p.lat ?? "");
          set("lng", p.lng ?? "");
          set("phone", p.phone ?? "");
          set("website", p.website ?? "");
        }}
      />
      <div>
        <Label>Nombre</Label>
        <Input name="name" required maxLength={160} defaultValue={initial.name ?? ""} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <Label>Cocina</Label>
          <Input name="cuisine" maxLength={80} defaultValue={initial.cuisine ?? ""} />
        </div>
        <div>
          <Label>Precio</Label>
          <Input name="price_level" maxLength={20} defaultValue={initial.price_level ?? ""} />
        </div>
        <div>
          <Label>Valoración</Label>
          <Input name="rating" type="number" min={0} max={5} defaultValue={initial.rating ?? ""} />
        </div>
      </div>
      <div>
        <Label>Dirección</Label>
        <Input name="address" maxLength={240} defaultValue={initial.address ?? ""} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Latitud</Label>
          <Input name="lat" type="number" step="any" defaultValue={initial.lat ?? ""} />
        </div>
        <div>
          <Label>Longitud</Label>
          <Input name="lng" type="number" step="any" defaultValue={initial.lng ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Teléfono</Label>
          <Input name="phone" maxLength={60} defaultValue={initial.phone ?? ""} />
        </div>
        <div>
          <Label>Web</Label>
          <Input name="website" type="url" maxLength={500} defaultValue={initial.website ?? ""} />
        </div>
      </div>
      <div>
        <Label>Relevancia</Label>
        <select
          name="relevance"
          defaultValue={initial.relevance ?? "otros"}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {RELEVANCE_VALUES.map((v) => (
            <option key={v} value={v}>
              {RELEVANCE_LABEL_SINGULAR[v]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label>Notas</Label>
        <Textarea name="notes" rows={3} maxLength={1000} defaultValue={initial.notes ?? ""} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="visited" defaultChecked={!!initial.visited} /> Aquí comimos
      </label>
      <Button type="submit" className="w-full">
        Guardar
      </Button>
    </form>
  );
}

// ---------- HOTELS ----------
function HotelsSection({ cityId, bias }: { cityId: string; bias: any }) {
  const qc = useQueryClient();
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [detailItem, setDetailItem] = useState<any | null>(null);
  const { data: items } = useQuery({
    queryKey: ["hotels", cityId],
    queryFn: async () =>
      (
        await supabase
          .from("hotels")
          .select("*")
          .eq("city_id", cityId)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });
  const updateRating = async (hotel: any, rating: number) => {
    const { error } = await supabase.from("hotels").update({ rating }).eq("id", hotel.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };
  const toggleVisited = async (hotel: any) => {
    const { error } = await supabase
      .from("hotels")
      .update({ visited: !hotel.visited })
      .eq("id", hotel.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };
  const toggleVisibility = async (hotel: any) => {
    const next = hotel.visibility === "public" ? "private" : "public";
    const { error } = await supabase.from("hotels").update({ visibility: next }).eq("id", hotel.id);
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };
  const del = async (hid: string) => {
    if (!confirm("¿Eliminar?")) return;
    await supabase.from("hotels").delete().eq("id", hid);
    qc.invalidateQueries({ queryKey: ["hotels", cityId] });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Nuevo hotel
        </Button>
      </div>
      <ItemDialog open={open} onOpenChange={setOpen} title="Nuevo hotel">
        <HotelForm
          cityId={cityId}
          userId={userId}
          bias={bias}
          onDone={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["hotels", cityId] });
          }}
        />
      </ItemDialog>
      <ItemDialog
        open={!!editItem}
        onOpenChange={(v) => !v && setEditItem(null)}
        title="Editar hotel"
      >
        {editItem && (
          <HotelForm
            cityId={cityId}
            userId={userId}
            bias={bias}
            item={editItem}
            onDone={() => {
              setEditItem(null);
              qc.invalidateQueries({ queryKey: ["hotels", cityId] });
            }}
          />
        )}
      </ItemDialog>
      {detailItem && (
        <EssentialPlacesPage
          publicMode={false}
          initialPlaceId={detailItem.id}
          initialCityId={cityId}
          initialSiteType="hotel"
          onInitialClose={() => setDetailItem(null)}
        />
      )}
      {items && items.length > 0 ? (
        <div className="space-y-6">
          {groupByRelevance(items as any[]).map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((h: any) => (
                  <article
                    key={h.id}
                    className="rounded-xl border border-border bg-card p-5 shadow-soft"
                  >
                    <PlaceMediaPreview
                      placeId={h.id}
                      siteType="hotel"
                      showPhotos={true}
                      showPosts={true}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setDetailItem(h)}
                          className="text-left font-display text-lg font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {h.name}
                        </button>
                        {h.check_in && (
                          <p className="text-xs text-muted-foreground">
                            {h.check_in} → {h.check_out ?? "?"}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void toggleVisibility(h)}
                          title={
                            h.visibility === "public"
                              ? "Público: hacer privado"
                              : "Privado: hacer público"
                          }
                          aria-label={
                            h.visibility === "public"
                              ? "Público: hacer privado"
                              : "Privado: hacer público"
                          }
                          className="rounded-md p-1 text-primary transition hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {h.visibility === "public" ? (
                            <Globe className="h-4 w-4" />
                          ) : (
                            <Lock className="h-4 w-4" />
                          )}
                        </button>
                        <Rating
                          value={h.rating}
                          onChange={(rating) => void updateRating(h, rating)}
                        />
                      </div>
                    </div>
                    {h.address && (
                      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" />
                        {h.address}
                      </p>
                    )}
                    {h.price && <p className="mt-2 text-sm font-medium">{h.price} €</p>}
                    {h.notes && <p className="mt-1 text-sm text-foreground/80">{h.notes}</p>}
                    <GoogleMeta item={h} />
                    <div className="mt-3 flex items-center justify-between">
                      {h.booking_url ? (
                        <a
                          href={h.booking_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-primary hover:underline"
                        >
                          Ver reserva →
                        </a>
                      ) : (
                        <span />
                      )}
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant={h.visited ? "secondary" : "outline"}
                          onClick={() => void toggleVisited(h)}
                        >
                          <HotelIcon className="h-3.5 w-3.5" />{" "}
                          {h.visited ? "Aquí nos alojamos" : "No visitados"}
                        </Button>
                        <SitePhotosLink cityId={cityId} kind="hotel" id={h.id} />
                        <Button size="sm" variant="ghost" onClick={() => setEditItem(h)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => del(h.id)}
                          className="text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState text="Aún no hay hoteles." />
      )}
    </div>
  );
}

function HotelForm({
  cityId,
  userId,
  bias,
  item,
  onDone,
}: {
  cityId: string;
  userId: string | null | undefined;
  bias: any;
  item?: any;
  onDone: () => void;
}) {
  const [g, setG] = useState<PlaceSuggestion | null>(null);
  const initial = item ?? {};
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const fd = new FormData(e.currentTarget);
    const base: any = {
      name: String(fd.get("name") || "").slice(0, 160),
      address: String(fd.get("address") || "").slice(0, 240) || null,
      lat: fd.get("lat") ? Number(fd.get("lat")) : null,
      lng: fd.get("lng") ? Number(fd.get("lng")) : null,
      check_in: (fd.get("check_in") as string) || null,
      check_out: (fd.get("check_out") as string) || null,
      price: fd.get("price") ? Number(fd.get("price")) : null,
      rating: fd.get("rating") ? Number(fd.get("rating")) : null,
      notes: String(fd.get("notes") || "").slice(0, 1000) || null,
      booking_url: String(fd.get("booking_url") || "").slice(0, 500) || null,
      visited: fd.get("visited") === "on",
      relevance: ((fd.get("relevance") as string) || "otros") as any,
      phone: String(fd.get("phone") || "").slice(0, 60) || null,
      website: String(fd.get("website") || "").slice(0, 500) || null,
    };
    if (g) {
      base.lat = g.lat;
      base.lng = g.lng;
      base.address = g.address;
      base.google_place_id = g.id;
      base.google_maps_url = g.googleMapsUri;
      base.google_rating = g.rating;
      base.phone = g.phone ?? base.phone;
      base.website = g.website ?? base.website;
    }
    const { error } = item
      ? await supabase.from("hotels").update(base).eq("id", item.id)
      : await supabase
          .from("hotels")
          .insert({ user_id: userId, city_id: cityId, visibility: "public", ...base });
    if (error) toast.error(error.message);
    else {
      toast.success(item ? "Actualizado" : "Añadido");
      onDone();
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <GooglePlacePicker
        bias={bias}
        label="Buscar hotel en Google Maps"
        onSelect={(p) => {
          setG(p);
          const set = (n: string, v: any) => {
            const el = document.querySelector<HTMLInputElement>(`[name="${n}"]`);
            if (el && v != null && v !== "") el.value = String(v);
          };
          set("name", p.name);
          set("address", p.address ?? "");
          set("lat", p.lat ?? "");
          set("lng", p.lng ?? "");
          set("phone", p.phone ?? "");
          set("website", p.website ?? "");
        }}
      />
      <div>
        <Label>Nombre</Label>
        <Input name="name" required maxLength={160} defaultValue={initial.name ?? ""} />
      </div>
      <div>
        <Label>Dirección</Label>
        <Input name="address" maxLength={240} defaultValue={initial.address ?? ""} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Latitud</Label>
          <Input name="lat" type="number" step="any" defaultValue={initial.lat ?? ""} />
        </div>
        <div>
          <Label>Longitud</Label>
          <Input name="lng" type="number" step="any" defaultValue={initial.lng ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Check-in</Label>
          <Input name="check_in" type="date" defaultValue={initial.check_in ?? ""} />
        </div>
        <div>
          <Label>Check-out</Label>
          <Input name="check_out" type="date" defaultValue={initial.check_out ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Precio (€)</Label>
          <Input name="price" type="number" step="0.01" defaultValue={initial.price ?? ""} />
        </div>
        <div>
          <Label>Valoración</Label>
          <Input name="rating" type="number" min={0} max={5} defaultValue={initial.rating ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Teléfono</Label>
          <Input name="phone" maxLength={60} defaultValue={initial.phone ?? ""} />
        </div>
        <div>
          <Label>Web</Label>
          <Input name="website" type="url" maxLength={500} defaultValue={initial.website ?? ""} />
        </div>
      </div>
      <div>
        <Label>Notas</Label>
        <Textarea name="notes" rows={3} maxLength={1000} defaultValue={initial.notes ?? ""} />
      </div>
      <div>
        <Label>Relevancia</Label>
        <select
          name="relevance"
          defaultValue={initial.relevance ?? "otros"}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {RELEVANCE_VALUES.map((v) => (
            <option key={v} value={v}>
              {RELEVANCE_LABEL_SINGULAR[v]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label>URL reserva</Label>
        <Input
          name="booking_url"
          type="url"
          maxLength={500}
          defaultValue={initial.booking_url ?? ""}
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="visited" defaultChecked={!!initial.visited} /> Aquí nos
        alojamos
      </label>
      <Button type="submit" className="w-full">
        Guardar
      </Button>
    </form>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
function SitePhotosLink({
  cityId,
  kind,
  id,
}: {
  cityId: string;
  kind: "place" | "restaurant" | "hotel";
  id: string;
}) {
  return (
    <Link
      to="/gallery"
      search={
        {
          trip: undefined,
          city: cityId,
          site: `${kind}:${id}`,
          upload: false,
          instagram: false,
        } as any
      }
      title="Ver fotos de este sitio"
      aria-label="Ver fotos de este sitio"
      className="inline-flex h-8 items-center rounded-md px-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      <CameraIcon className="h-3.5 w-3.5" />
    </Link>
  );
}
