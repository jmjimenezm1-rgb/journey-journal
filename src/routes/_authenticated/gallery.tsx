import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Upload,
  Camera,
  X,
  Share2,
  Lock,
  Globe,
  Star,
  Grid3x3,
  MapPin,
  ArrowUpFromLine,
  Instagram,
  Mail,
  MessageCircle,
  Trash2,
  SlidersHorizontal,
  ArrowDownWideNarrow,
  Download,
  ImageDown,
  Type,
  Rows3,
  LayoutGrid,
  Eraser,
  CheckSquare,
  Square,
  Pencil,
  Sparkles,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { HeicImage } from "@/components/HeicImage";
import { IconAction } from "@/components/IconAction";
import { convertHeicToJpeg, isHeicSource } from "@/lib/heic";
import { ShareDialog } from "@/components/ShareDialog";
import { MediaViewerDialog } from "@/components/MediaViewer";
import {
  fetchSites,
  parseSiteKey,
  siteKey,
  SITE_KIND_LABEL,
  type Site,
  type SiteKind,
} from "@/lib/sites";

export const Route = createFileRoute("/_authenticated/gallery")({
  head: () => ({ meta: [{ title: "Galería · Atlas" }] }),
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    trip: typeof s.trip === "string" ? s.trip : undefined,
    city: typeof s.city === "string" ? s.city : undefined,
    site: typeof s.site === "string" ? s.site : undefined,
    upload: s.upload === true || s.upload === "true",
    instagram: s.instagram === true || s.instagram === "true",
  }),
  component: GalleryPage,
});

declare global {
  interface Window {
    instgrm?: { Embeds?: { process: () => void } };
  }
}

function loadInstagramScript() {
  if (typeof window === "undefined") return;
  if (window.instgrm?.Embeds) {
    window.instgrm.Embeds.process();
    return;
  }
  const existing = document.querySelector<HTMLScriptElement>(
    'script[src*="instagram.com/embed.js"]',
  );
  if (existing) {
    existing.addEventListener("load", () => window.instgrm?.Embeds?.process());
    return;
  }
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.instagram.com/embed.js";
  s.onload = () => window.instgrm?.Embeds?.process();
  document.body.appendChild(s);
}

const INSTAGRAM_PAGE_SIZE = 1000;

async function fetchAllInstagramEmbeds(userId: string) {
  const result: any[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("instagram_embeds")
      .select("id,user_id,url,caption,city_id,trip_id,city_name,country,site_id,site_name,site_type,created_at,visibility,is_favorite")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, from + INSTAGRAM_PAGE_SIZE - 1);

    if (error) throw error;

    const page = data ?? [];
    result.push(...page);
    if (page.length < INSTAGRAM_PAGE_SIZE) break;
    from += INSTAGRAM_PAGE_SIZE;
  }

  return result;
}

async function fetchAllPhotos(userId: string, tripId?: string, cityId?: string) {
  const result: any[] = [];
  let from = 0;
  const { data: accessRows, error: accessError } = await supabase
    .from("resource_access")
    .select("resource_id")
    .eq("resource_type", "photo")
    .eq("grantee_user_id", userId);
  if (accessError) throw accessError;
  const sharedIds = (accessRows ?? []).map((row) => row.resource_id);
  const visibilityFilter = [
    `user_id.eq.${userId}`,
    ...(sharedIds.length ? [`id.in.(${sharedIds.join(",")})`] : []),
  ].join(",");

  while (true) {
    let query = supabase
      .from("photos")
      .select("id,user_id,storage_path,url,file_name,caption,category,city_id,trip_id,city_name,country,site_id,site_name,site_type,created_at,taken_at,visibility,is_cover,is_favorite")
      .or(visibilityFilter);
    if (tripId && tripId !== "all") query = query.eq("trip_id", tripId);
    if (cityId && cityId !== "all") query = query.eq("city_id", cityId);

    const { data, error } = await query
      .order("created_at", { ascending: false })
      .range(from, from + INSTAGRAM_PAGE_SIZE - 1);
    if (error) throw error;

    const page = data ?? [];
    result.push(...page);
    if (page.length < INSTAGRAM_PAGE_SIZE) break;
    from += INSTAGRAM_PAGE_SIZE;
  }

  return result;
}

type Visibility = "private" | "public";
type PhotoCategory = "beach" | "experience" | "food" | "monument" | "museum" | "nature" | "other";
type TripOption = { id: string; name: string };
type CityOption = {
  id: string;
  name: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
};
type TileSize = "sm" | "md" | "lg";

type Item = {
  id: string;
  kind: "photo" | "instagram";
  user_id: string;
  caption: string | null;
  city_id: string | null;
  trip_id: string | null;
  city_name: string | null;
  country: string | null;
  created_at: string;
  taken_at: string | null;
  visibility: Visibility;
  site_type: SiteKind | null;
  site_id: string | null;
  site_name: string | null;
  storage_path?: string;
  file_name?: string | null;
  category?: PhotoCategory | null;
  url?: string;
};

type AssignmentStrength = "exact" | "partial" | "weak";

function normalizedSearch(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function assignmentMatch(
  text: string,
  sites: Site[],
): { site: Site; strength: AssignmentStrength } | null {
  const source = normalizedSearch(text);
  if (!source) return null;
  const sourceTokens = source.split(" ").filter((token) => token.length >= 3);
  if (!sourceTokens.length) return null;

  const ranked = sites
    .map((site) => {
      const name = normalizedSearch(site.name);
      const nameTokens = name.split(" ").filter((token) => token.length >= 3);
      const exact = source === name || source.includes(name) || name.includes(source);
      const shared = sourceTokens.filter((token) =>
        nameTokens.some(
          (nameToken) =>
            nameToken === token || nameToken.includes(token) || token.includes(nameToken),
        ),
      );
      const ratio = shared.length / Math.max(sourceTokens.length, nameTokens.length, 1);
      const strength: AssignmentStrength | null = exact
        ? "exact"
        : ratio >= 0.5
          ? "partial"
          : ratio > 0
            ? "weak"
            : null;
      return { site, strength, score: exact ? 3 : ratio >= 0.5 ? 2 : ratio > 0 ? 1 : 0 };
    })
    .filter((candidate) => candidate.strength)
    .sort((a, b) => b.score - a.score || a.site.name.localeCompare(b.site.name));

  const best = ranked[0];
  return best ? { site: best.site, strength: best.strength! } : null;
}

const CATEGORIES = [
  { value: "all", label: "Todas" },
  { value: "monument", label: "Monumentos" },
  { value: "food", label: "Gastronomía" },
  { value: "nature", label: "Naturaleza" },
  { value: "museum", label: "Museos" },
  { value: "beach", label: "Playas" },
  { value: "experience", label: "Experiencias" },
  { value: "other", label: "Otras" },
];

const GRID_COLS: Record<TileSize, string> = {
  sm: "grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8",
  md: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6",
  lg: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4",
};

function InstagramUploadIcon({ className }: { className?: string }) {
  return (
    <span className={`relative inline-flex ${className ?? ""}`}>
      <Instagram className="h-full w-full" />
      <ArrowUpFromLine className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-background" />
    </span>
  );
}

function PhotoUploadIcon({ className }: { className?: string }) {
  return (
    <span className={`relative inline-flex ${className ?? ""}`}>
      <Camera className="h-full w-full" />
      <ArrowUpFromLine className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-background" />
    </span>
  );
}

function GalleryPage() {
  const qc = useQueryClient();
  const search = Route.useSearch();
  const fileRef = useRef<HTMLInputElement>(null);
  const excelRef = useRef<HTMLInputElement>(null);

  const [tileSize, setTileSize] = useState<TileSize>("lg");
  const [showCaption, setShowCaption] = useState(true);
  const [typeFilter, setTypeFilter] = useState<Set<"photo" | "instagram">>(
    () => new Set(["photo", "instagram"]),
  );
  const [favoritesOnly, setFavoritesOnly] = useState(true);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState("all");
  const [textFilter, setTextFilter] = useState("");
  const [tripFilter, setTripFilter] = useState<string>(search.trip ?? "all");
  const [cityFilter, setCityFilter] = useState<string>(search.city ?? "all");
  const [siteFilter, setSiteFilter] = useState<string>(search.site ?? "all");
  const [unassignedCityMediaOnly, setUnassignedCityMediaOnly] = useState(false);
  const [pendingSiteAssignments, setPendingSiteAssignments] = useState<Record<string, string>>({});
  const [assignmentStrengths, setAssignmentStrengths] = useState<
    Record<string, AssignmentStrength>
  >({});
  // Los valores de la URL ya están disponibles en el primer render. La consulta
  // no debe esperar a un segundo render para aplicar el filtro recibido.
  const [filtersReady, setFiltersReady] = useState(true);
  const [sort, setSort] = useState<"date_desc" | "date_asc" | "name_asc" | "favorites">(
    "date_desc",
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(search.upload === true);
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadTripId, setUploadTripId] = useState<string>(search.trip ?? "none");
  const [uploadCityId, setUploadCityId] = useState<string>(search.city ?? "none");
  const [uploadSite, setUploadSite] = useState<string>("none");
  const [uploadVisibility, setUploadVisibility] = useState<Visibility>("private");

  useEffect(() => {
    if (!search.upload) return;
    setUploadOpen(true);
    if (search.trip) setUploadTripId(search.trip);
    if (search.city) setUploadCityId(search.city);
  }, [search.upload, search.trip, search.city]);
  const [lightbox, setLightbox] = useState<Item | null>(null);
  const [viewerItem, setViewerItem] = useState<Item | null>(null);
  const [editingCaption, setEditingCaption] = useState("");
  const [editingCountry, setEditingCountry] = useState("");
  const [editingCityName, setEditingCityName] = useState("");
  const [editingTripId, setEditingTripId] = useState<string>("none");
  const [editingCityId, setEditingCityId] = useState<string>("none");
  const [editingSite, setEditingSite] = useState<string>("none");
  const [editingVisibility, setEditingVisibility] = useState<Visibility>("private");
  const [editingTakenAt, setEditingTakenAt] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [downloadingSelected, setDownloadingSelected] = useState(false);

  const [instaOpen, setInstaOpen] = useState(false);
  const [instaUrl, setInstaUrl] = useState("");
  const [instaCaption, setInstaCaption] = useState("");
  const [instaCountry, setInstaCountry] = useState("");
  const [instaCityName, setInstaCityName] = useState("");
  const [instaTakenAt, setInstaTakenAt] = useState("");

  useEffect(() => {
    if (search.instagram) setInstaOpen(true);
  }, [search.instagram]);

  useEffect(() => {
    setTripFilter(search.trip ?? "all");
    setCityFilter(search.city ?? "all");
    setSiteFilter(search.site ?? "all");
    setFiltersReady(true);
  }, [search.trip, search.city, search.site]);

  const { data: userId } = useQuery({
    queryKey: ["current-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const { data: trips } = useQuery({
    queryKey: ["trips-options", userId],
    enabled: !!userId,
    queryFn: async () =>
      ((
        await supabase
          .from("trips")
          .select("id,name")
          .eq("user_id", userId!)
          .order("created_at", { ascending: false })
      ).data ?? []) as TripOption[],
  });

  const { data: cities } = useQuery({
    queryKey: ["cities-options", userId],
    enabled: !!userId,
    queryFn: async () =>
      ((
        await supabase
          .from("cities")
          .select("id,name,country,lat,lng")
          .eq("user_id", userId!)
          .order("name")
      ).data ?? []) as CityOption[],
  });

  const { data: tripCities } = useQuery({
    queryKey: ["trip-cities-all", userId, trips?.map((trip) => trip.id).join(",")],
    enabled: !!userId && Boolean(trips?.length),
    queryFn: async () =>
      ((
        await supabase
          .from("trip_cities")
          .select("trip_id,city_id")
          .in(
            "trip_id",
            trips!.map((trip) => trip.id),
          )
      ).data ?? []) as Array<{ trip_id: string; city_id: string }>,
  });

  const { data: sites } = useQuery({
    queryKey: ["sites-all", userId],
    enabled: !!userId,
    queryFn: () => fetchSites(undefined, userId!),
  });

  const { data: photos } = useQuery({
    queryKey: ["photos", tripFilter, cityFilter],
    enabled: filtersReady,
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return [];
      try {
        return await fetchAllPhotos(user.id, tripFilter, cityFilter);
      } catch (error) {
        console.error(error);
        return [];
      }
    },
  });

  const { data: embeds } = useQuery({
    queryKey: ["embeds-all"],
    enabled: filtersReady,
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return [];
      try {
        return await fetchAllInstagramEmbeds(user.id);
      } catch (error) {
        console.error(error);
        return [];
      }
    },
  });

  const { data: favorites } = useQuery({
    queryKey: ["user-favorites", userId],
    enabled: !!userId,
    queryFn: async () =>
      (await supabase.from("user_favorites").select("*").eq("user_id", userId!)).data ?? [],
  });
  const favSet = useMemo(
    () => new Set((favorites ?? []).map((f: any) => `${f.target_type}:${f.target_id}`)),
    [favorites],
  );

  const hasInstagramRequiredFilter = useMemo(
    () =>
      favoritesOnly ||
      textFilter.trim().length > 0 ||
      tripFilter !== "all" ||
      cityFilter !== "all" ||
      siteFilter !== "all",
    [favoritesOnly, textFilter, tripFilter, cityFilter, siteFilter],
  );

  const toggleFavoritesFilter = () => {
    setFavoritesOnly((current) => {
      const next = !current;
      if (next) setTypeFilter(new Set(["photo", "instagram"]));
      return next;
    });
  };

  const toggleUnassignedCityMediaFilter = () => {
    setUnassignedCityMediaOnly((current) => {
      const next = !current;
      if (next) {
        setFavoritesOnly(false);
        setTypeFilter(new Set(["photo", "instagram"]));
        setSiteFilter("all");
      }
      if (!next) {
        setPendingSiteAssignments({});
        setAssignmentStrengths({});
      }
      return next;
    });
  };

  const toggleTypeFilter = (next: "photo" | "instagram") => {
    if (next === "instagram" && !hasInstagramRequiredFilter) {
      toast.error(
        "Para mostrar publicaciones de Instagram introduce antes una búsqueda o selecciona un viaje, una ciudad o un sitio.",
      );
      return;
    }
    setTypeFilter((current) => {
      if (current.size === 1 && current.has(next)) return current;
      const updated = new Set(current);
      if (updated.has(next)) updated.delete(next);
      else updated.add(next);
      return updated.size > 0 ? updated : new Set(["photo"]);
    });
  };

  const cityOptions = useMemo(() => {
    const all = cities ?? [];
    if (tripFilter === "all") return all;
    const ids = new Set(
      (tripCities ?? []).filter((tc) => tc.trip_id === tripFilter).map((tc) => tc.city_id),
    );
    const fromPhotos = [...(photos ?? []), ...(embeds ?? [])]
      .filter((r: any) => r.trip_id === tripFilter && r.city_id)
      .map((r: any) => r.city_id as string);
    fromPhotos.forEach((id) => ids.add(id));
    return all.filter((c) => ids.has(c.id));
  }, [cities, tripCities, tripFilter, photos, embeds]);

  const siteOptions = useMemo(() => {
    let all = sites ?? [];
    if (cityFilter !== "all") all = all.filter((s) => s.city_id === cityFilter);
    else if (tripFilter !== "all") {
      const ids = new Set(cityOptions.map((c) => c.id));
      all = all.filter((s) => (s.city_id && ids.has(s.city_id)) || s.trip_id === tripFilter);
    }
    return all;
  }, [sites, cityFilter, tripFilter, cityOptions]);

  const uploadSiteOptions = useMemo(
    () =>
      uploadCityId !== "none"
        ? (sites ?? []).filter((s) => s.city_id === uploadCityId)
        : (sites ?? []),
    [sites, uploadCityId],
  );
  const editingSiteOptions = useMemo(
    () =>
      editingCityId !== "none"
        ? (sites ?? []).filter((s) => s.city_id === editingCityId)
        : (sites ?? []),
    [sites, editingCityId],
  );

  useEffect(() => {
    // Mientras cities aún no ha terminado de cargarse, cityOptions está vacío y
    // no debe borrar el cityId recibido desde countries.$country.index.tsx.
    if (
      cityFilter !== "all" &&
      cities !== undefined &&
      !cityOptions.some((c) => c.id === cityFilter)
    )
      setCityFilter("all");
  }, [cities, cityOptions, cityFilter]);
  useEffect(() => {
    const parsed = parseSiteKey(siteFilter);
    if (parsed && !siteOptions.some((s) => s.id === parsed.id && s.kind === parsed.kind))
      setSiteFilter("all");
  }, [siteOptions, siteFilter]);
  useEffect(() => {
    if (!favoritesOnly && typeFilter.has("instagram") && !hasInstagramRequiredFilter)
      setTypeFilter(new Set(["photo"]));
  }, [typeFilter, favoritesOnly, hasInstagramRequiredFilter]);

  const toItem = (r: any, kind: "photo" | "instagram"): Item => ({
    id: r.id,
    kind,
    user_id: r.user_id,
    caption: r.caption,
    city_id: r.city_id,
    trip_id: r.trip_id,
    city_name: r.city_name ?? cities?.find((c) => c.id === r.city_id)?.name ?? null,
    country: r.country ?? cities?.find((c) => c.id === r.city_id)?.country ?? null,
    created_at: r.created_at,
    taken_at: r.taken_at,
    visibility: r.visibility,
    site_type: r.site_type ?? null,
    site_id: r.site_id ?? null,
    site_name: r.site_name ?? sites?.find((s) => s.id === r.site_id)?.name ?? null,
    ...(kind === "photo"
      ? { storage_path: r.storage_path, category: r.category, file_name: r.file_name ?? null }
      : { url: r.url }),
  });

  const items: Item[] = useMemo(
    () => [
      ...(photos ?? []).map((r: any) => toItem(r, "photo")),
      ...(embeds ?? []).map((r: any) => toItem(r, "instagram")),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photos, embeds, cities, sites],
  );

  const filtered = useMemo(() => {
    let out = items;
    out = out.filter((it) => typeFilter.has(it.kind));
    if (favoritesOnly) out = out.filter((it) => favSet.has(`${it.kind}:${it.id}`));
    if (unassignedCityMediaOnly) out = out.filter((it) => Boolean(it.city_id) && !it.site_id);
    if (category !== "all")
      out = out.filter((it) => it.kind === "photo" && it.category === category);
    if (tripFilter !== "all") out = out.filter((it) => it.trip_id === tripFilter);
    if (cityFilter !== "all") out = out.filter((it) => it.city_id === cityFilter);
    const parsedSite = parseSiteKey(siteFilter);
    if (parsedSite)
      out = out.filter((it) => it.site_id === parsedSite.id && it.site_type === parsedSite.kind);
    if (textFilter.trim()) {
      const q = normalizedSearch(textFilter);
      out = out.filter(
        (it) =>
          normalizedSearch(it.caption).includes(q) ||
          normalizedSearch(it.city_name).includes(q) ||
          normalizedSearch(it.site_name).includes(q) ||
          normalizedSearch(it.country).includes(q),
      );
    }
    const dateKey = (it: Item) => new Date(it.taken_at ?? it.created_at).getTime();
    const isFav = (it: Item) => favSet.has(`${it.kind}:${it.id}`);
    if (sort === "date_desc") out = out.slice().sort((a, b) => dateKey(b) - dateKey(a));
    else if (sort === "date_asc") out = out.slice().sort((a, b) => dateKey(a) - dateKey(b));
    else if (sort === "name_asc")
      out = out
        .slice()
        .sort((a, b) =>
          `${a.country ?? ""} ${a.city_name ?? ""}`.localeCompare(
            `${b.country ?? ""} ${b.city_name ?? ""}`,
          ),
        );
    else if (sort === "favorites")
      out = out
        .slice()
        .sort((a, b) => Number(isFav(b)) - Number(isFav(a)) || dateKey(b) - dateKey(a));
    return out;
  }, [
    items,
    typeFilter,
    favoritesOnly,
    unassignedCityMediaOnly,
    category,
    tripFilter,
    cityFilter,
    siteFilter,
    textFilter,
    sort,
    favSet,
  ]);

  useEffect(() => {
    if (filtered.some((i) => i.kind === "instagram")) loadInstagramScript();
  }, [filtered]);

  const activeFilterCount =
    (favoritesOnly ? 1 : 0) +
    (!(typeFilter.size === 1 && typeFilter.has("photo")) ? 1 : 0) +
    (category !== "all" ? 1 : 0) +
    (tripFilter !== "all" ? 1 : 0) +
    (cityFilter !== "all" ? 1 : 0) +
    (siteFilter !== "all" ? 1 : 0) +
    (textFilter.trim() ? 1 : 0) +
    (unassignedCityMediaOnly ? 1 : 0);

  const clearFilters = () => {
    setFavoritesOnly(true);
    setTypeFilter(new Set(["photo", "instagram"]));
    setCategory("all");
    setTripFilter("all");
    setCityFilter("all");
    setSiteFilter("all");
    setTextFilter("");
    setUnassignedCityMediaOnly(false);
    setPendingSiteAssignments({});
    setAssignmentStrengths({});
  };

  const toggleFavorite = async (it: Item) => {
    if (!userId) return;
    const key = `${it.kind}:${it.id}`;
    if (favSet.has(key)) {
      await supabase
        .from("user_favorites")
        .delete()
        .eq("user_id", userId)
        .eq("target_type", it.kind)
        .eq("target_id", it.id);
    } else {
      await supabase
        .from("user_favorites")
        .insert({ user_id: userId, target_type: it.kind, target_id: it.id });
    }
    if (it.kind === "instagram" && it.user_id === userId) {
      await supabase
        .from("instagram_embeds")
        .update({ is_favorite: !favSet.has(key) })
        .eq("id", it.id);
    }
    qc.invalidateQueries({ queryKey: ["user-favorites", userId] });
    if (it.kind === "instagram") qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const sitePatch = (value: string, list: Site[]) => {
    const parsed = parseSiteKey(value);
    if (!parsed) return { site_type: null, site_id: null, site_name: null };
    const found = list.find((s) => s.id === parsed.id && s.kind === parsed.kind);
    return { site_type: parsed.kind, site_id: parsed.id, site_name: found?.name ?? null };
  };

  const toggleVisibility = async (it: Item) => {
    if (userId !== it.user_id) return;
    const next: Visibility = it.visibility === "public" ? "private" : "public";
    const table = it.kind === "photo" ? "photos" : "instagram_embeds";
    const { error } = await supabase
      .from(table)
      .update({ visibility: next } as never)
      .eq("id", it.id);
    if (error) return toast.error(error.message);
    toast.success(next === "public" ? "Ahora es público" : "Ahora es privado");
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setUploading(false);
      return;
    }
    let ok = 0,
      fail = 0;
    for (const file of files) {
      let toUpload: Blob = file;
      let ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const isHeic = isHeicSource(file.name, file.type);
      if (isHeic) {
        try {
          toUpload = await convertHeicToJpeg(file);
          ext = "jpg";
        } catch {
          fail++;
          continue;
        }
      }
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("travel-photos").upload(path, toUpload, {
        upsert: false,
        contentType: isHeic ? "image/jpeg" : file.type || undefined,
      });
      if (upErr) {
        fail++;
        continue;
      }
      const {
        data: { publicUrl },
      } = supabase.storage.from("travel-photos").getPublicUrl(path);
      const city = cities?.find((c) => c.id === uploadCityId);
      const { error: insErr } = await supabase.from("photos").insert({
        user_id: user.id,
        storage_path: path,
        url: publicUrl,
        category: "other",
        caption: uploadCaption.trim() || null,
        trip_id: uploadTripId !== "none" ? uploadTripId : null,
        city_id: uploadCityId !== "none" ? uploadCityId : null,
        city_name: city?.name ?? null,
        country: city?.country ?? null,
        visibility: uploadVisibility,
        lat: uploadCityId !== "none" ? (city?.lat ?? null) : null,
        lng: uploadCityId !== "none" ? (city?.lng ?? null) : null,
        ...sitePatch(uploadSite, sites ?? []),
      } as never);
      if (insErr) fail++;
      else ok++;
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    setUploadCaption("");
    if (ok) toast.success(`${ok} foto${ok > 1 ? "s" : ""} subida${ok > 1 ? "s" : ""}`);
    if (fail) toast.error(`${fail} fallos`);
    qc.invalidateQueries({ queryKey: ["photos"] });
  };

  const openLightbox = (it: Item) => {
    // Los lugares pueden haberse creado desde otra pantalla mientras la galería
    // seguía montada. Fuerza la actualización antes de usar el selector del editor.
    void qc.refetchQueries({ queryKey: ["sites-all"], type: "active" });
    setLightbox(it);
    setEditingCaption(it.caption ?? "");
    setEditingCountry(it.country ?? "");
    setEditingCityName(it.city_name ?? "");
    setEditingTripId(it.trip_id ?? "none");
    setEditingCityId(it.city_id ?? "none");
    setEditingSite(it.site_type && it.site_id ? siteKey(it.site_type, it.site_id) : "none");
    setEditingVisibility(it.visibility);
    setEditingTakenAt(it.taken_at ? it.taken_at.slice(0, 10) : "");
  };

  const saveItem = async () => {
    if (!lightbox) return;
    setSaving(true);
    const patch = {
      caption: editingCaption.trim() || null,
      trip_id: editingTripId !== "none" ? editingTripId : null,
      city_id: editingCityId !== "none" ? editingCityId : null,
      country: editingCountry.trim() || null,
      city_name: editingCityName.trim() || null,
      visibility: editingVisibility,
      taken_at: editingTakenAt ? new Date(editingTakenAt).toISOString() : null,
      ...sitePatch(editingSite, sites ?? []),
    };
    const table = lightbox.kind === "photo" ? "photos" : "instagram_embeds";
    const { error } = await supabase
      .from(table)
      .update(patch as never)
      .eq("id", lightbox.id);
    setSaving(false);
    if (error) {
      toast.error("No se pudo guardar");
      return;
    }
    toast.success("Actualizado");
    setLightbox({ ...lightbox, ...(patch as any) });
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const deleteItem = async () => {
    if (!lightbox) return;
    if (!confirm("¿Eliminar este elemento?")) return;
    const table = lightbox.kind === "photo" ? "photos" : "instagram_embeds";
    const { error } = await supabase.from(table).delete().eq("id", lightbox.id);
    if (error) return toast.error(error.message);
    toast.success("Eliminado");
    setLightbox(null);
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const toggleSelect = (it: Item) => {
    const key = `${it.kind}:${it.id}`;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllFiltered = () => setSelected(new Set(filtered.map((i) => `${i.kind}:${i.id}`)));

  const downloadSelectedPhotos = async () => {
    const photosToDownload = items.filter(
      (item) =>
        selected.has(`${item.kind}:${item.id}`) && item.kind === "photo" && item.storage_path,
    );
    if (!photosToDownload.length) {
      toast.error("Selecciona al menos una fotografía para descargar.");
      return;
    }
    setDownloadingSelected(true);
    let downloaded = 0;
    for (const [index, item] of photosToDownload.entries()) {
      try {
        const { data: blob, error: downloadError } = await supabase.storage
          .from("travel-photos")
          .download(item.storage_path!);
        if (downloadError || !blob)
          throw downloadError ?? new Error("No se pudo descargar la imagen");
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        const baseName =
          (item.file_name?.trim() || item.caption?.trim() || `imagen-${index + 1}`)
            .replace(/\.[^/.]+$/, "")
            .replace(/[^a-z0-9áéíóúüñ_-]+/gi, "-")
            .replace(/^-+|-+$/g, "") || `imagen-${index + 1}`;
        const extension = item.storage_path!.split(".").pop()?.toLowerCase() || "jpg";
        anchor.href = objectUrl;
        anchor.download = `${baseName}.${extension}`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        downloaded++;
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      } catch {
        // Se continúa con las demás imágenes para no interrumpir una descarga múltiple.
      }
    }
    setDownloadingSelected(false);
    if (downloaded)
      toast.success(
        `${downloaded} imagen${downloaded === 1 ? "" : "es"} descargada${downloaded === 1 ? "" : "s"}.`,
      );
    else toast.error("No se pudieron descargar las imágenes seleccionadas.");
  };

  const deleteSelected = async () => {
    if (!selected.size) return;
    if (!confirm(`¿Eliminar ${selected.size} elemento(s)?`)) return;
    const photoIds: string[] = [];
    const embedIds: string[] = [];
    for (const key of selected) {
      const [kind, id] = key.split(":");
      (kind === "photo" ? photoIds : embedIds).push(id);
    }
    const paths = filtered
      .filter((i) => i.kind === "photo" && photoIds.includes(i.id) && i.storage_path)
      .map((i) => i.storage_path!) as string[];
    if (photoIds.length) {
      const { error } = await supabase.from("photos").delete().in("id", photoIds);
      if (error) return toast.error(error.message);
      if (paths.length) await supabase.storage.from("travel-photos").remove(paths);
    }
    if (embedIds.length) {
      const { error } = await supabase.from("instagram_embeds").delete().in("id", embedIds);
      if (error) return toast.error(error.message);
    }
    toast.success("Elementos eliminados");
    setSelected(new Set());
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const assignmentOptionsFor = (it: Item) =>
    (sites ?? []).filter((site) => site.city_id === it.city_id);
  const assignmentValueFor = (it: Item) => pendingSiteAssignments[`${it.kind}:${it.id}`] ?? "none";

  const saveSiteAssignments = async () => {
    if (!userId) return;
    const changes = filtered
      .map((it) => ({ it, value: pendingSiteAssignments[`${it.kind}:${it.id}`] }))
      .filter(({ it, value }) => it.user_id === userId && value && value !== "none");
    if (!changes.length) {
      toast.info("Selecciona al menos un lugar antes de guardar.");
      return;
    }

    const failures: string[] = [];
    for (const { it, value } of changes) {
      const table = it.kind === "photo" ? "photos" : "instagram_embeds";
      const patch = sitePatch(value!, assignmentOptionsFor(it));
      const { error } = await (supabase.from(table) as any)
        .update(patch)
        .eq("id", it.id)
        .eq("user_id", userId);
      if (error) failures.push(error.message);
    }
    if (failures.length) {
      toast.error(failures[0]);
      return;
    }
    toast.success(
      `${changes.length} asignación${changes.length === 1 ? "" : "es"} guardada${changes.length === 1 ? "" : "s"}.`,
    );
    setPendingSiteAssignments({});
    setAssignmentStrengths({});
    qc.invalidateQueries({ queryKey: ["photos"] });
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
    qc.invalidateQueries({ queryKey: ["sites-all"] });
  };

  const preassignInstagramPlaces = () => {
    const nextAssignments: Record<string, string> = {};
    const nextStrengths: Record<string, AssignmentStrength> = {};
    let matches = 0;
    for (const it of filtered) {
      if (it.kind !== "instagram") continue;
      const match = assignmentMatch(
        [it.site_name, it.caption].filter(Boolean).join(" "),
        assignmentOptionsFor(it),
      );
      if (!match) continue;
      const key = `${it.kind}:${it.id}`;
      nextAssignments[key] = siteKey(match.site.kind, match.site.id);
      nextStrengths[key] = match.strength;
      matches += 1;
    }
    setPendingSiteAssignments((current) => ({ ...current, ...nextAssignments }));
    setAssignmentStrengths((current) => ({ ...current, ...nextStrengths }));
    toast.success(
      matches
        ? `${matches} post${matches === 1 ? "" : "s"} preasignado${matches === 1 ? "" : "s"}. Revisa y guarda los cambios.`
        : "No se encontraron coincidencias de lugares.",
    );
  };

  const addInstagram = async () => {
    if (
      !/^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(
        instaUrl.trim(),
      )
    ) {
      toast.error("URL de Instagram no válida");
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("instagram_embeds").insert({
      user_id: user.id,
      url: instaUrl.trim().split("?")[0],
      caption: instaCaption.trim() || null,
      country: instaCountry.trim() || null,
      city_name: instaCityName.trim() || null,
      taken_at: instaTakenAt ? new Date(instaTakenAt).toISOString() : null,
      visibility: uploadVisibility,
      trip_id: uploadTripId !== "none" ? uploadTripId : null,
      city_id: uploadCityId !== "none" ? uploadCityId : null,
      ...sitePatch(uploadSite, sites ?? []),
    } as never);
    if (error) return toast.error(error.message);
    toast.success("Post añadido");
    setInstaOpen(false);
    setInstaUrl("");
    setInstaCaption("");
    setInstaCountry("");
    setInstaCityName("");
    setInstaTakenAt("");
    qc.invalidateQueries({ queryKey: ["embeds-all"] });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const payload: Array<Record<string, unknown>> = [];
      for (const r of rows) {
        const url = String(r.url ?? r.URL ?? r.Url ?? "")
          .trim()
          .split("?")[0];
        if (!/^https?:\/\/(www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i.test(url))
          continue;
        const rawDate = r.fecha ?? r.date ?? r.Date;
        let taken_at: string | null = null;
        if (rawDate) {
          if (typeof rawDate === "number") {
            const d = XLSX.SSF.parse_date_code(rawDate);
            if (d)
              taken_at = new Date(Date.UTC(d.y, d.m - 1, d.d, d.H || 0, d.M || 0)).toISOString();
          } else {
            const d = new Date(String(rawDate));
            if (!Number.isNaN(d.getTime())) taken_at = d.toISOString();
          }
        }
        const loc = String(r.ubicacion ?? r.ubicación ?? r.location ?? r.Location ?? "").trim();
        let country: string | null = null,
          city_name: string | null = null;
        if (loc.includes(",")) {
          const parts = loc.split(",").map((s) => s.trim());
          city_name = parts[0] || null;
          country = parts[1] || null;
        } else if (loc) {
          city_name = loc;
        }
        let city_id: string | null = null,
          trip_id: string | null = null;
        const cityRef = String(r.ciudad ?? r.city ?? "").trim();
        if (cityRef && cities?.length) {
          const match = cities.find((c) => c.name.toLowerCase() === cityRef.toLowerCase());
          if (match) {
            city_id = match.id;
            if (!city_name) city_name = match.name;
            if (!country) country = match.country;
          } else if (!city_name) city_name = cityRef;
        }
        const tripRef = String(r.viaje ?? r.trip ?? "").trim();
        if (tripRef && trips?.length) {
          const match = trips.find((t) => t.name.toLowerCase() === tripRef.toLowerCase());
          if (match) trip_id = match.id;
        }
        let site_type: SiteKind | null = null,
          site_id: string | null = null,
          site_name: string | null = null;
        const siteRef = String(r.sitio ?? r.site ?? r.lugar ?? "").trim();
        if (siteRef) {
          site_name = siteRef;
          const pool = (sites ?? []).filter((s) => !city_id || s.city_id === city_id);
          const match = (pool.length ? pool : (sites ?? [])).find(
            (s) => s.name.toLowerCase() === siteRef.toLowerCase(),
          );
          if (match) {
            site_type = match.kind;
            site_id = match.id;
            site_name = match.name;
          }
        }
        const rawVisibility = String(
          r.visibility ?? r.Visibility ?? r.visibilidad ?? r.Visibilidad ?? "private",
        )
          .trim()
          .toLowerCase();
        const visibility: Visibility =
          rawVisibility === "public" || rawVisibility === "publica" || rawVisibility === "pública"
            ? "public"
            : "private";
        payload.push({
          user_id: user.id,
          url,
          caption: String(r.comentario ?? r.caption ?? r.Caption ?? "").trim() || null,
          taken_at,
          country,
          city_name,
          city_id,
          trip_id,
          site_type,
          site_id,
          site_name,
          visibility,
        });
      }
      if (!payload.length) {
        toast.error("No se encontraron filas válidas en el Excel");
        return;
      }
      const normUrl = (u: string) => u.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
      const byUrl = new Map<string, any>();
      for (const p of payload) byUrl.set(normUrl(String(p.url)), p);
      const existing = await fetchAllInstagramEmbeds(user.id);
      const existingByUrl = new Map<string, string>();
      for (const e of existing as { id: string; url: string }[])
        if (e.url) existingByUrl.set(normUrl(e.url), e.id);
      const toInsert: any[] = [];
      let updated = 0;
      for (const [key, p] of byUrl) {
        const existingId = existingByUrl.get(key);
        if (existingId) {
          const { user_id: _u, url: _url, ...changes } = p;
          const { error } = await supabase
            .from("instagram_embeds")
            .update(changes as never)
            .eq("id", existingId);
          if (error) return toast.error(error.message);
          updated++;
        } else toPush(p);
      }
      function toPush(p: any) {
        toInsert.push(p);
      }
      if (toInsert.length) {
        const { error } = await supabase.from("instagram_embeds").insert(toInsert as never);
        if (error) return toast.error(error.message);
      }
      toast.success(`${toInsert.length} publicaciones nuevas, ${updated} actualizadas`);
      if (excelRef.current) excelRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["embeds-all"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al leer el Excel");
    }
  };

  const exportExcel = async (scope: "filtered" | "all") => {
    setExporting(true);
    try {
      let exportItems = filtered;
      if (scope === "all") {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Debes iniciar sesión para exportar la galería");
        const [allPhotos, allEmbeds] = await Promise.all([
          fetchAllPhotos(user.id),
          fetchAllInstagramEmbeds(user.id),
        ]);
        exportItems = [
          ...allPhotos.map((row) => toItem(row, "photo")),
          ...allEmbeds.map((row) => toItem(row, "instagram")),
        ];
      }

      const rows = exportItems.map((it) => ({
        tipo: it.kind === "photo" ? "foto" : "instagram",
        nombre_archivo:
          it.kind === "photo" && it.file_name
            ? `${it.file_name}.${it.storage_path?.split(".").pop()?.toLowerCase() || "jpg"}`
            : "",
        url: it.kind === "instagram" ? (it.url ?? "") : (it.storage_path ?? ""),
        fecha: (it.taken_at ?? it.created_at).slice(0, 10),
        comentario: it.caption ?? "",
        ciudad: it.city_name ?? "",
        pais: it.country ?? "",
        sitio: it.site_name ?? "",
        tipo_sitio: it.site_type ? SITE_KIND_LABEL[it.site_type] : "",
        viaje: trips?.find((t) => t.id === it.trip_id)?.name ?? "",
        visibilidad: it.visibility === "public" ? "publica" : "privada",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Galeria");
      XLSX.writeFile(wb, "galeria-atlas.xlsx");
      setExportOpen(false);
      toast.success(`${rows.length} elementos exportados`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo exportar la galería");
    } finally {
      setExporting(false);
    }
  };

  const shareItem = (channel: "wa" | "mail", it: Item) => {
    const link = it.kind === "instagram" ? (it.url ?? "") : signedOrPublicUrl(it);
    const text = `${it.caption ?? ""} ${link}`.trim();
    if (channel === "wa") window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    else
      window.open(
        `mailto:?subject=${encodeURIComponent("Compartido desde Atlas")}&body=${encodeURIComponent(text)}`,
      );
  };

  const activeSite = parseSiteKey(siteFilter);
  const activeSiteName = activeSite
    ? (sites ?? []).find((s) => s.id === activeSite.id)?.name
    : null;

  return (
    <div className="space-y-5">
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Exportar galería</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Elige qué elementos quieres incluir en el fichero Excel.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              variant="outline"
              disabled={exporting}
              onClick={() => void exportExcel("filtered")}
            >
              Solo lo filtrado
              <span className="block text-xs font-normal text-muted-foreground">
                {filtered.length} elementos
              </span>
            </Button>
            <Button disabled={exporting} onClick={() => void exportExcel("all")}>
              Todo mi contenido
              <span className="block text-xs font-normal text-primary-foreground/80">
                Fotos y publicaciones
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <header className="space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Memorias</p>
          <h1 className="mt-1 truncate font-display text-3xl font-bold sm:text-4xl">Galería</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 [&>*]:shrink-0">
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Filtros"
                className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium ${activeFilterCount ? "border-primary bg-primary/10 text-primary" : "border-input hover:bg-muted"}`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden xl:inline">Filtros</span>
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-sm">
              <SheetHeader>
                <SheetTitle>Filtros</SheetTitle>
              </SheetHeader>
              <div className="mt-6 space-y-4">
                <div>
                  <Label>Búsqueda</Label>
                  <Input
                    value={textFilter}
                    onChange={(e) => setTextFilter(e.target.value)}
                    placeholder="Texto, país, ciudad o sitio…"
                  />
                </div>
                <div>
                  <Label>Contenido</Label>
                  <button
                    type="button"
                    onClick={toggleFavoritesFilter}
                    aria-pressed={favoritesOnly}
                    className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${favoritesOnly ? "border-amber-300 bg-amber-50 text-amber-600" : "text-muted-foreground hover:bg-muted"}`}
                  >
                    <Star className={`h-3.5 w-3.5 ${favoritesOnly ? "fill-current" : ""}`} /> Solo
                    favoritos
                  </button>
                  <button
                    type="button"
                    onClick={toggleUnassignedCityMediaFilter}
                    aria-pressed={unassignedCityMediaOnly}
                    className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${unassignedCityMediaOnly ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"}`}
                  >
                    <MapPin className="h-3.5 w-3.5" /> Fotos y posts con ciudad sin lugar
                  </button>
                </div>
                <div>
                  <Label>Tipo</Label>
                  <div className="mt-1 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleTypeFilter("photo")}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${typeFilter.has("photo") ? "border-red-300 bg-red-50 text-red-600" : "text-muted-foreground hover:bg-muted"}`}
                    >
                      <Camera className="h-3.5 w-3.5" /> Fotos
                    </button>
                    <button
                      type="button"
                      disabled={!hasInstagramRequiredFilter}
                      onClick={() => toggleTypeFilter("instagram")}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${typeFilter.has("instagram") ? "border-red-300 bg-red-50 text-red-600" : "text-muted-foreground hover:bg-muted"}`}
                    >
                      <Instagram className="h-3.5 w-3.5" /> Instagram
                    </button>
                  </div>
                </div>
                <div>
                  <Label>Viaje</Label>
                  <Select
                    value={tripFilter}
                    onValueChange={(v) => {
                      setTripFilter(v);
                      setCityFilter("all");
                      setSiteFilter("all");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los viajes</SelectItem>
                      {trips?.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Ciudad</Label>
                  <Select
                    value={cityFilter}
                    onValueChange={(v) => {
                      setCityFilter(v);
                      setSiteFilter("all");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las ciudades</SelectItem>
                      {cityOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                          {c.country ? `, ${c.country}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Sitio</Label>
                  <Select value={siteFilter} onValueChange={setSiteFilter}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los sitios</SelectItem>
                      {siteOptions.map((s) => (
                        <SelectItem key={siteKey(s.kind, s.id)} value={siteKey(s.kind, s.id)}>
                          {SITE_KIND_LABEL[s.kind]} · {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Categoría</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button variant="outline" className="w-full" onClick={clearFilters}>
                  <Eraser className="h-4 w-4" /> Limpiar filtros
                </Button>
              </div>
            </SheetContent>
          </Sheet>

          <div className="inline-flex rounded-md border border-input p-0.5">
            <IconAction
              icon={LayoutGrid}
              label="Miniaturas pequeñas"
              labelFrom="never"
              variant="ghost"
              onClick={() => setTileSize("sm")}
              className={tileSize === "sm" ? "bg-secondary text-foreground" : ""}
            />
            <IconAction
              icon={Grid3x3}
              label="Miniaturas medianas"
              labelFrom="never"
              variant="ghost"
              onClick={() => setTileSize("md")}
              className={tileSize === "md" ? "bg-secondary text-foreground" : ""}
            />
            <IconAction
              icon={Rows3}
              label="Miniaturas grandes"
              labelFrom="never"
              variant="ghost"
              onClick={() => setTileSize("lg")}
              className={tileSize === "lg" ? "bg-secondary text-foreground" : ""}
            />
          </div>

          <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
            <SelectTrigger
              className="h-9 w-9 justify-center p-0 xl:w-48 xl:justify-between xl:px-3"
              aria-label="Ordenar"
            >
              <ArrowDownWideNarrow className="h-4 w-4 shrink-0 xl:hidden" />
              <span className="hidden xl:inline">
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Fecha (más reciente)</SelectItem>
              <SelectItem value="date_asc">Fecha (más antiguo)</SelectItem>
              <SelectItem value="name_asc">País / ciudad (A-Z)</SelectItem>
              <SelectItem value="favorites">Favoritos primero</SelectItem>
            </SelectContent>
          </Select>

          <IconAction
            icon={CheckSquare}
            label={selectMode ? "Salir de selección" : "Seleccionar elementos"}
            active={selectMode}
            onClick={() => {
              setSelectMode((v) => !v);
              setSelected(new Set());
            }}
          />
          {unassignedCityMediaOnly && (
            <>
              <IconAction
                icon={Save}
                label="Guardar lugares seleccionados"
                onClick={() => void saveSiteAssignments()}
              />
              <IconAction
                icon={Sparkles}
                label="Preasignar lugares en posts"
                onClick={preassignInstagramPlaces}
              />
            </>
          )}
          {selectMode && (
            <>
              <IconAction
                icon={ImageDown}
                label="Descarga tus imágenes"
                labelFrom="lg"
                disabled={selected.size === 0 || downloadingSelected}
                onClick={() => void downloadSelectedPhotos()}
              />
              <IconAction icon={LayoutGrid} label="Seleccionar todo" onClick={selectAllFiltered} />
              <IconAction
                icon={Eraser}
                label="Quitar selección"
                onClick={() => setSelected(new Set())}
              />
              <IconAction
                icon={Trash2}
                label={`Eliminar seleccionados (${selected.size})`}
                variant="danger"
                disabled={selected.size === 0}
                onClick={deleteSelected}
              />
            </>
          )}
          <IconAction
            icon={InstagramUploadIcon}
            label="Añadir post"
            onClick={() => setInstaOpen((v) => !v)}
            active={instaOpen}
          />
          <IconAction
            icon={PhotoUploadIcon}
            label="Datos de subida"
            onClick={() => {
              void qc.refetchQueries({ queryKey: ["sites-all"], type: "active" });
              setUploadOpen((v) => !v);
            }}
            active={uploadOpen}
          />
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleExcelUpload}
          />
          <IconAction
            icon={ArrowUpFromLine}
            label="Importar posts de Instagram (Excel)"
            onClick={() => excelRef.current?.click()}
          />
          <IconAction icon={Download} label="Exportar Excel" onClick={() => setExportOpen(true)} />
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/*,.heic,.heif,image/heic,image/heif"
            className="hidden"
            onChange={handleUpload}
          />

          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
            <Input
              value={textFilter}
              onChange={(e) => setTextFilter(e.target.value)}
              placeholder="Texto, país, ciudad o sitio…"
              className="h-9 min-w-0 flex-1 text-xs sm:w-64 sm:flex-none"
            />
            <button
              type="button"
              aria-label="Filtrar favoritos"
              title={favoritesOnly ? "Mostrar todo el contenido" : "Mostrar solo favoritos"}
              onClick={toggleFavoritesFilter}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition ${favoritesOnly ? "border-amber-300 bg-amber-50 text-amber-600" : "border-input text-muted-foreground hover:bg-muted"}`}
            >
              <Star className={`h-4 w-4 ${favoritesOnly ? "fill-current" : ""}`} />
            </button>
            <button
              type="button"
              aria-label="Filtrar fotos"
              title="Filtrar fotos"
              onClick={() => toggleTypeFilter("photo")}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition ${typeFilter.has("photo") ? "border-red-300 bg-red-50 text-red-600" : "border-input text-muted-foreground hover:bg-muted"}`}
            >
              <Camera className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Filtrar Instagram"
              title={
                hasInstagramRequiredFilter
                  ? "Filtrar Instagram"
                  : "Introduce una búsqueda o selecciona viaje, ciudad o sitio para activar Instagram"
              }
              disabled={!hasInstagramRequiredFilter}
              onClick={() => toggleTypeFilter("instagram")}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40 ${typeFilter.has("instagram") ? "border-red-300 bg-red-50 text-red-600" : "border-input text-muted-foreground hover:bg-muted"}`}
            >
              <Instagram className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {uploadOpen && (
        <div className="grid gap-3 rounded-2xl border border-border bg-card p-3 md:grid-cols-3 lg:grid-cols-5">
          <Input
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="Pie de foto (subida)"
          />
          <Select value={uploadTripId} onValueChange={setUploadTripId}>
            <SelectTrigger>
              <SelectValue placeholder="Viaje" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin viaje</SelectItem>
              {trips?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={uploadCityId}
            onValueChange={(v) => {
              setUploadCityId(v);
              setUploadSite("none");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Ciudad" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin ciudad</SelectItem>
              {cities?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  {c.country ? `, ${c.country}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={uploadSite} onValueChange={setUploadSite}>
            <SelectTrigger>
              <SelectValue placeholder="Sitio" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin sitio</SelectItem>
              {uploadSiteOptions.map((s) => (
                <SelectItem key={siteKey(s.kind, s.id)} value={siteKey(s.kind, s.id)}>
                  {SITE_KIND_LABEL[s.kind]} · {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={uploadVisibility}
            onValueChange={(v) => setUploadVisibility(v as Visibility)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">Privada</SelectItem>
              <SelectItem value="public">Pública</SelectItem>
            </SelectContent>
          </Select>
          <Button
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="md:col-span-3 lg:col-span-5"
          >
            <Upload className="h-4 w-4" /> {uploading ? "Subiendo…" : "Subir foto con estos datos"}
          </Button>
          <p className="text-xs text-muted-foreground md:col-span-3 lg:col-span-5">
            <strong>Excel:</strong> <code>url</code>, <code>fecha</code>, <code>ubicacion</code>,{" "}
            <code>comentario</code>. Opcionales: <code>ciudad</code>, <code>viaje</code>,{" "}
            <code>sitio</code>.
          </p>
        </div>
      )}

      {instaOpen && (
        <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 md:grid-cols-6">
          <Input
            placeholder="https://www.instagram.com/p/…"
            value={instaUrl}
            onChange={(e) => setInstaUrl(e.target.value)}
          />
          <Input
            placeholder="Comentario"
            value={instaCaption}
            onChange={(e) => setInstaCaption(e.target.value)}
          />
          <Input
            placeholder="País"
            value={instaCountry}
            onChange={(e) => setInstaCountry(e.target.value)}
          />
          <Input
            placeholder="Ciudad"
            value={instaCityName}
            onChange={(e) => setInstaCityName(e.target.value)}
          />
          <Input
            type="date"
            value={instaTakenAt}
            onChange={(e) => setInstaTakenAt(e.target.value)}
          />
          <Button onClick={addInstagram}>Añadir</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{filtered.length} elementos</span>
        {typeFilter.size !== 1 || typeFilter.has("instagram") ? (
          <Chip
            label={typeFilter.has("photo") ? "Fotos e Instagram" : "Instagram"}
            onClear={() => setTypeFilter(new Set(["photo"]))}
          />
        ) : null}
        {category !== "all" && (
          <Chip
            label={CATEGORIES.find((c) => c.value === category)?.label ?? "Categoría"}
            onClear={() => setCategory("all")}
          />
        )}
        {tripFilter !== "all" && (
          <Chip
            label={trips?.find((t) => t.id === tripFilter)?.name ?? "Viaje"}
            onClear={() => {
              setTripFilter("all");
              setCityFilter("all");
              setSiteFilter("all");
            }}
          />
        )}
        {cityFilter !== "all" && (
          <Chip
            label={cities?.find((c) => c.id === cityFilter)?.name ?? "Ciudad"}
            onClear={() => {
              setCityFilter("all");
              setSiteFilter("all");
            }}
          />
        )}
        {activeSiteName && <Chip label={activeSiteName} onClear={() => setSiteFilter("all")} />}
        {textFilter.trim() && (
          <Chip label={`"${textFilter.trim()}"`} onClear={() => setTextFilter("")} />
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-16 text-center">
          <Camera className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-4 text-muted-foreground">No hay elementos con estos filtros.</p>
        </div>
      ) : (
        <div className={`grid gap-3 ${GRID_COLS[tileSize]}`}>
          {filtered.map((it) => (
            <CardItem
              key={`${it.kind}:${it.id}`}
              it={it}
              favSet={favSet}
              showCaption={showCaption}
              onOpen={openLightbox}
              onFav={toggleFavorite}
              onShare={shareItem}
              onToggleVisibility={toggleVisibility}
              onView={setViewerItem}
              selectMode={selectMode}
              selected={selected.has(`${it.kind}:${it.id}`)}
              onToggleSelect={toggleSelect}
              assignmentMode={unassignedCityMediaOnly}
              assignmentOptions={assignmentOptionsFor(it)}
              assignmentValue={assignmentValueFor(it)}
              assignmentStrength={assignmentStrengths[`${it.kind}:${it.id}`]}
              onAssignmentChange={(value) => {
                const key = `${it.kind}:${it.id}`;
                setPendingSiteAssignments((current) => ({ ...current, [key]: value }));
                setAssignmentStrengths((current) => {
                  const next = { ...current };
                  delete next[key];
                  return next;
                });
              }}
            />
          ))}
        </div>
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/95 p-6"
          onClick={() => setLightbox(null)}
        >
          <button
            className="absolute right-6 top-6 rounded-full bg-white/10 p-2 text-cream hover:bg-white/20"
            onClick={() => setLightbox(null)}
          >
            <X />
          </button>
          <div
            className="flex max-h-[92vh] w-full max-w-5xl flex-col gap-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.kind === "photo" ? (
              <HeicImage
                storagePath={lightbox.storage_path!}
                alt={lightbox.caption ?? ""}
                className="mx-auto max-h-[65vh] w-auto max-w-full rounded-lg object-contain"
              />
            ) : (
              <iframe
                src={`${(lightbox.url ?? "").replace(/\/$/, "")}/embed`}
                title={lightbox.caption ?? "Instagram"}
                className="mx-auto h-[65vh] w-full max-w-md rounded-lg border-0 bg-white"
              />
            )}
            <div className="grid gap-3 rounded-xl bg-white/5 p-4 md:grid-cols-2">
              <Textarea
                value={editingCaption}
                onChange={(e) => setEditingCaption(e.target.value)}
                placeholder="Pie de foto / comentario"
                rows={2}
                className="md:col-span-2 bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
              />
              <Input
                value={editingCountry}
                onChange={(e) => setEditingCountry(e.target.value)}
                placeholder="País"
                className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
              />
              <Input
                value={editingCityName}
                onChange={(e) => setEditingCityName(e.target.value)}
                placeholder="Ciudad"
                className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
              />
              <Select value={editingTripId} onValueChange={setEditingTripId}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue placeholder="Viaje" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin viaje</SelectItem>
                  {trips?.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={editingCityId}
                onValueChange={(v) => {
                  setEditingCityId(v);
                  setEditingSite("none");
                }}
              >
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue placeholder="Ciudad relacionada" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin ciudad</SelectItem>
                  {cities?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.country ? `, ${c.country}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={editingSite} onValueChange={setEditingSite}>
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue placeholder="Sitio" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin sitio</SelectItem>
                  {editingSiteOptions.map((s) => (
                    <SelectItem key={siteKey(s.kind, s.id)} value={siteKey(s.kind, s.id)}>
                      {SITE_KIND_LABEL[s.kind]} · {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={editingVisibility}
                onValueChange={(v) => setEditingVisibility(v as Visibility)}
              >
                <SelectTrigger className="bg-white/10 text-cream border-white/20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Privada</SelectItem>
                  <SelectItem value="public">Pública</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={editingTakenAt}
                onChange={(e) => setEditingTakenAt(e.target.value)}
                className="bg-white/10 text-cream placeholder:text-cream/50 border-white/20"
              />
              <div className="md:col-span-2 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => shareItem("wa", lightbox)}
                  className="border-white/20 bg-white/10 text-cream hover:bg-white/20"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => shareItem("mail", lightbox)}
                  className="border-white/20 bg-white/10 text-cream hover:bg-white/20"
                >
                  <Mail className="h-4 w-4" /> Email
                </Button>
                {lightbox.kind === "photo" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShareOpen(true)}
                    className="border-white/20 bg-white/10 text-cream hover:bg-white/20"
                  >
                    <Share2 className="h-4 w-4" /> Acceso
                  </Button>
                )}
                <Button size="sm" variant="destructive" onClick={deleteItem}>
                  <Trash2 className="h-4 w-4" /> Eliminar
                </Button>
                <Button size="sm" onClick={saveItem} disabled={saving}>
                  {saving ? "Guardando…" : "Guardar"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      <MediaViewerDialog
        items={
          viewerItem
            ? [
                {
                  id: viewerItem.id,
                  kind: viewerItem.kind,
                  storage_path: viewerItem.storage_path,
                  url: viewerItem.url,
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
      {lightbox?.kind === "photo" && (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          resourceType="photo"
          resourceId={lightbox.id}
          ownerUserId={lightbox.user_id}
        />
      )}
    </div>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-primary">
      {label}
      <button onClick={onClear} aria-label={`Quitar filtro ${label}`}>
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function signedOrPublicUrl(it: Item): string {
  if (it.kind === "instagram") return it.url ?? "";
  if (!it.storage_path) return "";
  const { data } = supabase.storage.from("travel-photos").getPublicUrl(it.storage_path);
  return data.publicUrl;
}

function CardItem({
  it,
  favSet,
  showCaption,
  onOpen,
  onView,
  onFav,
  onShare,
  onToggleVisibility,
  selectMode,
  selected,
  onToggleSelect,
  assignmentMode,
  assignmentOptions,
  assignmentValue,
  assignmentStrength,
  onAssignmentChange,
}: {
  it: Item;
  favSet: Set<string>;
  showCaption: boolean;
  onOpen: (it: Item) => void;
  onView: (it: Item) => void;
  onFav: (it: Item) => void;
  onShare: (channel: "wa" | "mail", it: Item) => void;
  onToggleVisibility?: (it: Item) => void;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (it: Item) => void;
  assignmentMode?: boolean;
  assignmentOptions?: Site[];
  assignmentValue?: string;
  assignmentStrength?: AssignmentStrength;
  onAssignmentChange?: (value: string) => void;
}) {
  const isFav = favSet.has(`${it.kind}:${it.id}`);
  const meta = [it.site_name, it.city_name, it.country].filter(Boolean).join(" · ");
  const instaEmbed =
    it.kind === "instagram" && it.url ? `${it.url.replace(/\/$/, "")}/embed` : null;
  const interactiveInsta = Boolean(instaEmbed) && !selectMode;
  return (
    <div
      className={`group relative overflow-hidden rounded-xl bg-secondary shadow-soft ${selected ? "ring-2 ring-primary" : ""}`}
    >
      {interactiveInsta ? (
        <div className="block w-full text-left">
          <div className="relative aspect-square w-full overflow-hidden">
            <iframe
              src={instaEmbed!}
              title={it.caption ?? "Instagram"}
              loading="lazy"
              scrolling="no"
              className="absolute inset-0 h-[150%] w-full -translate-y-[16%] border-0 bg-white"
            />
            <button
              type="button"
              onClick={() => onView(it)}
              className="absolute bottom-0 left-[16%] right-[16%] top-0 z-10 cursor-zoom-in"
              aria-label="Ampliar publicación de Instagram"
            />
            <span className="pointer-events-none absolute right-1.5 bottom-1.5 rounded bg-background/80 p-1 backdrop-blur">
              <Instagram className="h-3 w-3 text-primary" />
            </span>
            {showCaption && (it.caption || meta) && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent p-2 text-cream">
                {it.caption && (
                  <p className="line-clamp-2 text-[11px] leading-tight">{it.caption}</p>
                )}
                {meta && <p className="mt-0.5 line-clamp-1 text-[10px] text-cream/75">{meta}</p>}
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          onClick={() => (selectMode && onToggleSelect ? onToggleSelect(it) : onView(it))}
          className="block w-full text-left"
        >
          <div className="relative aspect-square w-full overflow-hidden">
            {it.kind === "photo" ? (
              <HeicImage
                storagePath={it.storage_path!}
                alt={it.caption ?? ""}
                className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
              />
            ) : instaEmbed ? (
              <>
                <iframe
                  src={instaEmbed}
                  title={it.caption ?? "Instagram"}
                  loading="lazy"
                  scrolling="no"
                  className="pointer-events-none absolute inset-0 h-[150%] w-full -translate-y-[16%] border-0 bg-white"
                />
                <span className="absolute right-1.5 bottom-1.5 rounded bg-background/80 p-1 backdrop-blur">
                  <Instagram className="h-3 w-3 text-primary" />
                </span>
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-clay/40 to-primary/30 p-3 text-center">
                <Instagram className="h-8 w-8 text-primary" />
                <span className="line-clamp-3 text-xs text-foreground/80">
                  {it.caption ?? "Publicación de Instagram"}
                </span>
              </div>
            )}
            {showCaption && (it.caption || meta) && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent p-2 text-cream">
                {it.caption && (
                  <p className="line-clamp-2 text-[11px] leading-tight">{it.caption}</p>
                )}
                {meta && <p className="mt-0.5 line-clamp-1 text-[10px] text-cream/75">{meta}</p>}
              </div>
            )}
          </div>
        </button>
      )}
      {assignmentMode && (
        <div
          className="border-t border-border/60 bg-card p-2"
          onClick={(event) => event.stopPropagation()}
        >
          <Select
            value={assignmentValue ?? "none"}
            onValueChange={(value) => onAssignmentChange?.(value)}
          >
            <SelectTrigger
              className={`h-8 w-full text-xs ${
                assignmentStrength === "exact"
                  ? "border-emerald-600 bg-emerald-100 text-emerald-900"
                  : assignmentStrength === "partial"
                    ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                    : assignmentStrength === "weak"
                      ? "border-amber-400 bg-amber-50 text-amber-900"
                      : ""
              }`}
            >
              <SelectValue placeholder="Asignar lugar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin lugar</SelectItem>
              {(assignmentOptions ?? []).map((site) => (
                <SelectItem key={siteKey(site.kind, site.id)} value={siteKey(site.kind, site.id)}>
                  {SITE_KIND_LABEL[site.kind]} · {site.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {selectMode && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect?.(it);
          }}
          aria-label={selected ? "Quitar de la selección" : "Seleccionar"}
          className="absolute left-1.5 bottom-1.5 z-10 rounded-md bg-background/90 p-1 shadow-soft backdrop-blur"
        >
          {selected ? (
            <CheckSquare className="h-4 w-4 text-primary" />
          ) : (
            <Square className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
      )}
      <div className="absolute right-1.5 top-1.5 z-10 flex gap-1 opacity-100 transition">
        {(it.kind === "instagram" || it.kind === "photo") && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpen(it);
            }}
            title="Editar publicación"
            aria-label="Editar publicación"
            className="rounded-full bg-background/85 p-1.5 shadow-soft backdrop-blur hover:bg-background"
          >
            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFav(it);
          }}
          title={isFav ? "Quitar favorito" : "Marcar favorito"}
          className="rounded-full bg-background/85 p-1.5 shadow-soft backdrop-blur hover:bg-background"
        >
          <Star
            className={`h-3.5 w-3.5 ${isFav ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground"}`}
          />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onShare("wa", it);
          }}
          title="Compartir en WhatsApp"
          className="rounded-full bg-background/85 p-1.5 shadow-soft backdrop-blur hover:bg-background"
        >
          <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onShare("mail", it);
          }}
          title="Compartir por email"
          className="rounded-full bg-background/85 p-1.5 shadow-soft backdrop-blur hover:bg-background"
        >
          <Mail className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </div>
      <div className="absolute left-1.5 top-1.5 z-10 flex gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleVisibility?.(it);
          }}
          className="rounded bg-background/80 p-1 backdrop-blur transition hover:bg-background"
          title={
            it.visibility === "public"
              ? "Público · pulsa para hacerlo privado"
              : "Privado · pulsa para hacerlo público"
          }
          aria-label={it.visibility === "public" ? "Hacer privado" : "Hacer público"}
        >
          {it.visibility === "public" ? (
            <Globe className="h-3 w-3" />
          ) : (
            <Lock className="h-3 w-3" />
          )}
        </button>
        {isFav && (
          <span className="rounded bg-background/80 p-1 backdrop-blur">
            <Star className="h-3 w-3 fill-yellow-400 text-yellow-500" />
          </span>
        )}
      </div>
    </div>
  );
}
