import { NotificationSettings } from "@/components/admin/NotificationSettings";
import { HomePageSettings } from "@/components/admin/HomePageSettings";
import {
  FeaturedContentPicker,
  type FeaturedOption,
} from "@/components/admin/FeaturedContentPicker";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Shield,
  Users,
  Plane,
  MapPin,
  Image as ImageIcon,
  Upload,
  Video,
  FileText,
  Presentation,
  Trash2,
  Globe2,
  MessageCircle,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronRight,
  Star,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  COUNTRY_FIGURE_OPTIONS,
  countryFigureValues,
  normalizeCountryKey,
  type CountryFigureSettings,
} from "@/lib/country-figures";
import type { Tables } from "@/integrations/supabase/types";

type WelcomeContentType = "home_media" | "trip" | "city" | "place" | "photo" | "instagram" | "route";
type AdminComment = Tables<"comments">;

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Admin · Atlas" }] }),
  beforeLoad: async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw redirect({ to: "/login" });
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!data) throw redirect({ to: "/dashboard" });
  },
  component: AdminPage,
});

function AdminPage() {
  const queryClient = useQueryClient();
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [selectedCommentIds, setSelectedCommentIds] = useState<Set<string>>(new Set());
  const [commentsBusy, setCommentsBusy] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    "recent-trips": true,
    "all-users": true,
    comments: true,
    "home-content": true,
    "home-featured": true,
    "country-data": true,
    "place-media": true,
  });

  const toggleSection = (section: string) =>
    setCollapsedSections((current) => ({ ...current, [section]: !current[section] }));

  const SectionToggle = ({ section }: { section: string }) => {
    const collapsed = Boolean(collapsedSections[section]);
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => toggleSection(section)}
        aria-label={collapsed ? "Desplegar apartado" : "Plegar apartado"}
        title={collapsed ? "Desplegar apartado" : "Plegar apartado"}
      >
        {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
      </Button>
    );
  };

  const { data: stats } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const [profiles, trips, cities, photos] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("trips").select("*", { count: "exact", head: true }),
        supabase.from("cities").select("*", { count: "exact", head: true }),
        supabase.from("photos").select("*", { count: "exact", head: true }),
      ]);
      return {
        users: profiles.count ?? 0,
        trips: trips.count ?? 0,
        cities: cities.count ?? 0,
        photos: photos.count ?? 0,
      };
    },
  });

  const { data: recent } = useQuery({
    queryKey: ["admin-recent"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id,name,status,created_at,user_id")
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return { trips: data ?? [] };
    },
  });

  const { data: allUsers } = useQuery<
    Array<{
      id: string;
      requestId: string | null;
      display_name: string | null;
      email: string | null;
      status: string;
      created_at: string;
      can_use_ai: boolean;
    }>
  >({
    queryKey: ["admin-all-users"],
    queryFn: async () => {
      const [profiles, requests, roles] = await Promise.all([
        supabase.from("profiles").select("id,display_name,created_at"),
        supabase
          .from("access_requests")
          .select("id,user_id,display_name,email,status,can_use_ai,created_at"),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      if (profiles.error) throw profiles.error;
      if (requests.error) throw requests.error;
      if (roles.error) throw roles.error;
      const requestByUser = new Map(
        (requests.data ?? []).map((request) => [request.user_id, request]),
      );
      const rolesByUser = new Map<string, string[]>();
      for (const role of roles.data ?? [])
        rolesByUser.set(role.user_id, [...(rolesByUser.get(role.user_id) ?? []), role.role]);
      return (profiles.data ?? [])
        .map((profile) => {
          const request = requestByUser.get(profile.id);
          const hasRole = (rolesByUser.get(profile.id) ?? []).some(
            (role) => role === "admin" || role === "collaborator",
          );
          const status = request?.status ?? (hasRole ? "approved" : "pending");
          return {
            id: profile.id,
            requestId: request?.id ?? null,
            display_name: request?.display_name ?? profile.display_name,
            email: request?.email ?? null,
            status,
            created_at: request?.created_at ?? profile.created_at,
            can_use_ai: request?.can_use_ai ?? status === "approved",
          };
        })
        .sort((a, b) => {
          const rank = (status: string) =>
            status === "pending" ? 0 : status === "approved" ? 1 : 2;
          return (
            rank(a.status) - rank(b.status) ||
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
    },
  });

  const { data: homeMedia } = useQuery({
    queryKey: ["admin-home-media"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("home_media")
        .select("id,storage_path,media_type,show_on_home,show_in_guide,display_target,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: featuredContent = [] } = useQuery({
    queryKey: ["admin-home-featured"],
    queryFn: async () =>
      (
        await (supabase as any)
          .from("home_featured_content")
          .select("id,slot,content_type,content_id")
          .order("slot")
      ).data ?? [],
  });

  // Opciones para «Lo destacado de la semana»: todo el contenido público,
  // paginado, para que el buscador no deje fuera nada por un límite de
  // filas. Cada categoría se carga por su cuenta: si una falla, las demás
  // siguen disponibles y el apartado avisa de cuál falta.
  const { data: featuredOptionsData, isLoading: featuredOptionsLoading } = useQuery({
    queryKey: ["admin-home-featured-options"],
    queryFn: async (): Promise<{ options: FeaturedOption[]; failedCategories: string[] }> => {
      const fetchAll = async (
        label: string,
        page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>,
      ): Promise<{ label: string; rows: any[]; failed: boolean }> => {
        const rows: any[] = [];
        try {
          for (let from = 0; ; from += 1000) {
            const { data, error } = await page(from, from + 999);
            if (error) throw error;
            rows.push(...(data ?? []));
            if ((data ?? []).length < 1000) break;
          }
          return { label, rows, failed: false };
        } catch {
          return { label, rows, failed: true };
        }
      };

      const [trips, cities, places, photos, posts, profiles] = await Promise.all([
        fetchAll("viajes", (from, to) =>
          supabase
            .from("trips")
            .select("id,name,ciudad_origen,ciudad_destino,countries,start_date")
            .eq("visibility", "public")
            .order("name")
            .order("id")
            .range(from, to),
        ),
        fetchAll("ciudades", (from, to) =>
          supabase
            .from("cities")
            .select("id,name,country")
            .eq("visibility", "public")
            .order("name")
            .order("id")
            .range(from, to),
        ),
        fetchAll("lugares", (from, to) =>
          supabase
            .from("places")
            .select("id,name,categoria,city_id")
            .eq("visibility", "public")
            .order("name")
            .order("id")
            .range(from, to),
        ),
        fetchAll("fotografías", (from, to) =>
          supabase
            .from("photos")
            .select("id,caption,site_name,city_name,country,trip_id,created_at")
            .eq("visibility", "public")
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        fetchAll("Instagram", (from, to) =>
          supabase
            .from("instagram_embeds")
            .select("id,caption,site_name,city_name,country,trip_id,created_at")
            .eq("visibility", "public")
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        fetchAll("viajeros", (from, to) =>
          supabase
            .from("profiles")
            .select("id,display_name,public_passport")
            .order("display_name")
            .order("id")
            .range(from, to),
        ),
      ]);

      const cityById = new Map(cities.rows.map((city: any) => [city.id, city]));
      const tripById = new Map(trips.rows.map((trip: any) => [trip.id, trip]));
      const joinParts = (parts: Array<string | null | undefined>) =>
        Array.from(new Set(parts.map((part) => part?.trim()).filter(Boolean))).join(" · ");
      const monthYear = (value: string | null | undefined) => {
        if (!value) return "";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
          ? ""
          : date.toLocaleDateString("es-ES", { month: "short", year: "numeric" });
      };

      const options: FeaturedOption[] = [
        ...trips.rows.map((trip: any) => {
          const countries = Array.isArray(trip.countries) ? trip.countries.join(", ") : "";
          const detail = joinParts([
            trip.ciudad_destino,
            countries,
            trip.start_date ? String(trip.start_date).slice(0, 4) : "",
          ]);
          return {
            type: "trip" as const,
            id: trip.id,
            title: trip.name,
            detail,
            searchText: `Viaje ${trip.name} ${trip.ciudad_origen ?? ""} ${detail}`,
          };
        }),
        ...cities.rows.map((city: any) => ({
          type: "city" as const,
          id: city.id,
          title: city.name,
          detail: city.country ?? "",
          searchText: `Ciudad ${city.name} ${city.country ?? ""}`,
        })),
        ...places.rows.map((place: any) => {
          const city = place.city_id ? cityById.get(place.city_id) : undefined;
          const detail = joinParts([city?.name, city?.country, place.categoria]);
          return {
            type: "place" as const,
            id: place.id,
            title: place.name,
            detail,
            searchText: `Lugar ${place.name} ${detail}`,
          };
        }),
        ...photos.rows.map((photo: any) => {
          const tripName = photo.trip_id ? tripById.get(photo.trip_id)?.name : "";
          const title =
            photo.caption || photo.site_name || photo.city_name || "Fotografía sin título";
          const detail = joinParts([
            photo.site_name !== title ? photo.site_name : "",
            photo.city_name !== title ? photo.city_name : "",
            photo.country,
            tripName,
            monthYear(photo.created_at),
          ]);
          return {
            type: "photo" as const,
            id: photo.id,
            title,
            detail,
            searchText: `Fotografía ${title} ${detail}`,
          };
        }),
        ...posts.rows.map((post: any) => {
          const tripName = post.trip_id ? tripById.get(post.trip_id)?.name : "";
          const title =
            post.caption || post.site_name || post.city_name || "Publicación de Instagram";
          const detail = joinParts([
            post.site_name !== title ? post.site_name : "",
            post.city_name !== title ? post.city_name : "",
            post.country,
            tripName,
            monthYear(post.created_at),
          ]);
          return {
            type: "instagram" as const,
            id: post.id,
            title,
            detail,
            searchText: `Instagram ${title} ${detail}`,
          };
        }),
        ...profiles.rows.flatMap((profile: any) => {
          const title = profile.display_name || "Viajero";
          const optionsForProfile: FeaturedOption[] = [];
          if (profile.public_passport) {
            optionsForProfile.push({
              type: "passport",
              id: profile.id,
              title,
              detail: "Pasaporte digital",
              searchText: `Pasaporte digital ${title}`,
            });
          }
          optionsForProfile.push({
            type: "profile",
            id: profile.id,
            title,
            detail: "Favoritos",
            searchText: `Favoritos ${title}`,
          });
          return optionsForProfile;
        }),
      ];

      return {
        options,
        failedCategories: [trips, cities, places, photos, posts, profiles]
          .filter((result) => result.failed)
          .map((result) => result.label),
      };
    },
  });
  const featuredOptions = featuredOptionsData?.options ?? [];
  const featuredAssignedSlots: Record<string, number> = Object.fromEntries(
    (featuredContent as any[]).map((item) => [
      `${item.content_type}:${item.content_id}`,
      item.slot,
    ]),
  );

  const { data: comments = [] } = useQuery<AdminComment[]>({
    queryKey: ["admin-comments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const commentIdsForAction = useMemo(() => {
    if (!selectedCommentIds.size) return [];
    const parentById = new Map(comments.map((comment) => [comment.id, comment.parent_id]));
    const selectedRoots = new Set<string>();
    const selectedReplies = new Set<string>();
    const findRoot = (id: string) => {
      let current = id;
      const visited = new Set<string>();
      while (parentById.get(current) && !visited.has(current)) {
        visited.add(current);
        current = parentById.get(current)!;
      }
      return current;
    };
    selectedCommentIds.forEach((id) => {
      if (parentById.get(id)) selectedReplies.add(id);
      else selectedRoots.add(id);
    });
    return comments
      .filter(
        (comment) => selectedReplies.has(comment.id) || selectedRoots.has(findRoot(comment.id)),
      )
      .map((comment) => comment.id);
  }, [comments, selectedCommentIds]);

  const { data: homeMediaSettings } = useQuery({
    queryKey: ["admin-home-media-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("home_media_settings") as any)
        .select(
          "button_pulse,icon_menu_pulse,floating_back_enabled,floating_home_enabled,welcome_button_label,welcome_content_type,welcome_content_id,welcome_route,welcome_route_format,show_country_figures_web,show_country_figures_mobile,country_figure_icons,hide_country_data,show_place_photos,show_place_posts,comments_likes_rows,comments_hide_comments",
        )
        .eq("id", true)
        .maybeSingle();
      // Mantener la pantalla operativa si el despliegue de la migración de
      // multimedia de lugares aún no se ha aplicado en el proyecto remoto.
      // En ese caso los checks nuevos quedan activos por defecto y podrán
      // persistirse cuando exista la columna correspondiente.
      if (error) {
        console.warn("No se pudieron cargar los parámetros multimedia de lugares:", error.message);
        return {
          button_pulse: false,
          icon_menu_pulse: false,
          floating_back_enabled: false,
          floating_home_enabled: false,
          welcome_button_label: "Mensaje de bienvenida",
          welcome_content_type: "home_media" as WelcomeContentType,
          welcome_content_id: null,
          welcome_route: null,
          welcome_route_format: "internal",
          show_country_figures_web: true,
          show_country_figures_mobile: true,
          country_figure_icons: {},
          hide_country_data: false,
          show_place_photos: true,
          show_place_posts: true,
        };
      }
      return data as any;
    },
  });

  const { data: countrySources } = useQuery({
    queryKey: ["admin-country-figure-sources"],
    queryFn: async () => {
      const [trips, cities] = await Promise.all([
        supabase.from("trips").select("countries"),
        supabase.from("cities").select("country"),
      ]);
      if (trips.error) throw trips.error;
      if (cities.error) throw cities.error;
      const values = [
        ...(trips.data ?? []).flatMap((trip: any) =>
          Array.isArray(trip.countries) ? trip.countries : [],
        ),
        ...(cities.data ?? []).map((city: any) => city.country),
      ];
      return Array.from(
        new Map(
          values
            .filter(Boolean)
            .map((country) => [normalizeCountryKey(country), String(country).trim()]),
        ).entries(),
      )
        .map(([key, country]) => ({ key, country }))
        .sort((a, b) => a.country.localeCompare(b.country, "es"));
    },
  });

  const welcomeType =
    (homeMediaSettings?.welcome_content_type as WelcomeContentType | undefined) ?? "home_media";
  const {
    data: welcomeTargets = [],
    isLoading: welcomeTargetsLoading,
    error: welcomeTargetsError,
  } = useQuery({
    queryKey: ["admin-welcome-targets", welcomeType],
    enabled: welcomeType !== "home_media" && welcomeType !== "route",
    queryFn: async () => {
      if (welcomeType === "trip") {
        const { data, error } = await supabase
          .from("trips")
          .select("id,name,start_date")
          .eq("visibility", "public")
          .order("name");
        if (error) throw error;
        return data ?? [];
      }
      if (welcomeType === "city") {
        const { data, error } = await supabase
          .from("cities")
          .select("id,name,country")
          .eq("visibility", "public")
          .order("name");
        if (error) throw error;
        return data ?? [];
      }
      if (welcomeType === "place") {
        const { data, error } = await supabase
          .from("places")
          .select("id,name,city_id")
          .eq("visibility", "public")
          .eq("relevance", "imprescindible")
          .eq("rating", 5)
          .order("name");
        if (error) throw error;
        return data ?? [];
      }
      if (welcomeType === "photo") {
        const { data, error } = await supabase
          .from("photos")
          .select("id,caption,city_name,site_name")
          .eq("visibility", "public")
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) throw error;
        return data ?? [];
      }
      const { data, error } = await supabase
        .from("instagram_embeds")
        .select("id,caption,city_name,site_name")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const setWelcomeContent = async (update: {
    welcome_button_label?: string;
    welcome_content_type?: WelcomeContentType;
    welcome_content_id?: string | null;
    welcome_route?: string | null;
    welcome_route_format?: "internal" | "url";
  }) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
        current ? { ...current, ...update } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["home-welcome-content"] });
    }
  };

  const saveFeatured = async (slot: number, value: string): Promise<boolean> => {
    if (!value) {
      const { error } = await (supabase as any)
        .from("home_featured_content")
        .delete()
        .eq("slot", slot);
      if (error) {
        toast.error(error.message);
        return false;
      }
    } else {
      const [content_type, content_id] = value.split(":");
      const { error } = await (supabase as any).from("home_featured_content").upsert(
        {
          slot,
          content_type,
          content_id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slot" },
      );
      if (error) {
        toast.error(error.message);
        return false;
      }
    }
    queryClient.invalidateQueries({ queryKey: ["admin-home-featured"] });
    queryClient.invalidateQueries({ queryKey: ["home-featured-content"] });
    toast.success(value ? `Destacado ${slot} actualizado.` : `Destacado ${slot} sin asignar.`);
    return true;
  };

  const uploadHomeMedia = async () => {
    if (!mediaFile) {
      toast.error("Selecciona primero una imagen, un vídeo, un PDF o un PowerPoint.");
      return;
    }
    const fileExtension = mediaFile.name.split(".").pop()?.toLowerCase() ?? "";
    const mediaType = mediaFile.type.startsWith("video/")
      ? "video"
      : mediaFile.type.startsWith("image/")
        ? "image"
        : mediaFile.type === "application/pdf" || fileExtension === "pdf"
          ? "pdf"
          : mediaFile.type === "application/vnd.ms-powerpoint" ||
              mediaFile.type ===
                "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
              fileExtension === "ppt" ||
              fileExtension === "pptx"
            ? "powerpoint"
            : null;
    if (!mediaType) {
      toast.error("Solo se permiten imágenes, vídeos, PDF o PowerPoint.");
      return;
    }
    if (mediaFile.size > 50 * 1024 * 1024) {
      toast.error("El archivo no puede superar los 50 MB.");
      return;
    }

    setUploadingMedia(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("No hay una sesión activa.");

      const extension =
        fileExtension ||
        (mediaType === "video" ? "mp4" : mediaType === "pdf" ? "pdf" : mediaType === "powerpoint" ? "pptx" : "jpg");
      const storagePath = `${user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("home-media")
        .upload(storagePath, mediaFile, {
          contentType: mediaFile.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase.from("home_media").insert({
        storage_path: storagePath,
        media_type: mediaType,
        show_on_home: false,
        show_in_guide: false,
        display_target: "both",
        created_by: user.id,
      });
      if (insertError) throw insertError;

      setMediaFile(null);
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
      toast.success("Contenido guardado correctamente.");
    } catch (error: any) {
      toast.error(error?.message ?? "No se pudo guardar el contenido.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const setHomeMediaTarget = async (id: string, target: "web" | "mobile" | "both") => {
    const current = (homeMedia ?? []).find((media) => media.id === id);
    if (current) {
      for (const field of ["show_on_home", "show_in_guide"] as const) {
        const activeOthers = (homeMedia ?? []).filter((media) => media[field] && media.id !== id);
        if (
          current[field] &&
          (activeOthers.length >= 2 ||
            activeOthers.some(
              (media) =>
                media.display_target === "both" ||
                target === "both" ||
                media.display_target === target,
            ))
        ) {
          toast.error("Ya existe otro contenido asignado a ese canal.");
          return;
        }
      }
    }
    const { error } = await supabase
      .from("home_media")
      .update({ display_target: target })
      .eq("id", id);
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
  };

  const setHomeMediaDestination = async (
    id: string,
    field: "show_on_home" | "show_in_guide",
    enabled: boolean,
  ) => {
    const current = (homeMedia ?? []).find((media) => media.id === id);
    if (!current) return;
    if (enabled) {
      const activeOthers = (homeMedia ?? []).filter((media) => media[field] && media.id !== id);
      if (
        activeOthers.length >= 2 ||
        activeOthers.some(
          (media) =>
            media.display_target === "both" ||
            current.display_target === "both" ||
            media.display_target === current.display_target,
        )
      ) {
        toast.error("Solo puedes asignar un contenido por canal en cada destino.");
        return;
      }
    }
    const update =
      field === "show_on_home" ? { show_on_home: enabled } : { show_in_guide: enabled };
    const { error } = await supabase.from("home_media").update(update).eq("id", id);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-guide"] });
    }
  };

  const setGlobalButtonPulse = async (enabled: boolean) => {
    const { error } = await supabase
      .from("home_media_settings")
      .update({ button_pulse: enabled, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-settings"] });
    }
  };

  const setIconMenuPulse = async (enabled: boolean) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ icon_menu_pulse: enabled, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
        current ? { ...current, icon_menu_pulse: enabled } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-settings"] });
    }
  };

  const setFloatingHeaderSetting = async (
    field: "floating_back_enabled" | "floating_home_enabled",
    enabled: boolean,
  ) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ [field]: enabled, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
        current ? { ...current, [field]: enabled } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["floating-header-settings"] });
    }
  };

  const setCountryFigureVisibility = async (channel: "web" | "mobile", enabled: boolean) => {
    const update =
      channel === "web"
        ? { show_country_figures_web: enabled }
        : { show_country_figures_mobile: enabled };
    const { error } = await supabase.from("home_media_settings").update(update).eq("id", true);
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
  };

  const setCountryDataVisibility = async (hidden: boolean) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ hide_country_data: hidden, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
        current ? { ...current, hide_country_data: hidden } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
    }
  };

  const setCountryFigureIcon = async (country: string, slot: 0 | 1, icon: string) => {
    const key = normalizeCountryKey(country);
    const currentSettings = ((homeMediaSettings as any)?.country_figure_icons ??
      {}) as CountryFigureSettings;
    const current = Object.prototype.hasOwnProperty.call(currentSettings, key)
      ? [...(currentSettings[key] ?? [])]
      : countryFigureValues(country);
    current[slot] = icon;
    const nextValues = Array.from(new Set(current.filter(Boolean))).slice(0, 2);
    const nextSettings: CountryFigureSettings = { ...currentSettings, [key]: nextValues };
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ country_figure_icons: nextSettings, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.setQueryData(["admin-home-media-settings"], (currentSettingsData: any) =>
      currentSettingsData
        ? { ...currentSettingsData, country_figure_icons: nextSettings }
        : currentSettingsData,
    );
    queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
  };

  const setPlaceMediaVisibility = async (
    field: "show_place_photos" | "show_place_posts",
    enabled: boolean,
  ) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ [field]: enabled, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["place-media-settings"] });
    }
  };

  const setCommentsDisplaySetting = async (update: {
    comments_likes_rows?: number;
    comments_hide_comments?: boolean;
  }) => {
    const { error } = await (supabase.from("home_media_settings") as any)
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) toast.error(error.message);
    else {
      queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
        current ? { ...current, ...update } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["admin-home-media-settings"] });
      queryClient.invalidateQueries({ queryKey: ["public-comments-settings"] });
    }
  };

  const deleteHomeMedia = async (media: { id: string; storage_path: string }) => {
    if (!window.confirm("¿Borrar este contenido de la pantalla de inicio?")) return;
    const { error: rowError } = await supabase.from("home_media").delete().eq("id", media.id);
    if (rowError) {
      toast.error(rowError.message);
      return;
    }
    const { error: fileError } = await supabase.storage
      .from("home-media")
      .remove([media.storage_path]);
    if (fileError)
      toast.warning("El registro se borró, pero no se pudo borrar el archivo almacenado.");
    else toast.success("Contenido borrado.");
    queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
    queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
  };

  const _legacySetHomeMediaVisibility = async (id: string, visible: boolean) => {
    const media = (homeMedia ?? []).find((item) => item.id === id);
    if (visible && media) {
      const activeOthers = (homeMedia ?? []).filter((item) => item.show_on_home && item.id !== id);
      if (
        activeOthers.length >= 2 ||
        activeOthers.some(
          (item) =>
            item.display_target === "both" ||
            media.display_target === "both" ||
            item.display_target === media.display_target,
        )
      ) {
        toast.error("Solo puedes tener un contenido por canal: uno web y uno móvil.");
        return;
      }
    }
    if (visible && media) {
      const { error } = await supabase
        .from("home_media")
        .update({ show_on_home: true })
        .eq("id", id);
      if (error) toast.error(error.message);
      else queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      return;
    }
    const { error } = await supabase
      .from("home_media")
      .update({ show_on_home: false })
      .eq("id", id);
    if (error) toast.error(error.message);
    else {
      queryClient.invalidateQueries({ queryKey: ["admin-home-media"] });
      queryClient.invalidateQueries({ queryKey: ["home-media-visible"] });
    }
  };

  const toggleUserAuthorization = async (request: { id: string; status: string }) => {
    const approved = request.status !== "approved";
    if (!request.id) return;
    const { error } = await supabase.rpc("review_access_request", {
      _request_id: request.id,
      _decision: approved ? "approved" : "rejected",
      _role: approved ? "collaborator" : undefined,
    });
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-all-users"] });
  };

  const toggleAiPermission = async (userId: string, enabled: boolean) => {
    const { error } = await supabase.rpc("set_ai_permission", {
      _user_id: userId,
      _enabled: enabled,
    });
    if (error) toast.error(error.message);
    else queryClient.invalidateQueries({ queryKey: ["admin-all-users"] });
  };

  const updateSelectedComments = async (isPublic: boolean) => {
    if (!commentIdsForAction.length) return;
    setCommentsBusy(true);
    const { error } = await supabase
      .from("comments")
      .update({ is_public: isPublic, updated_at: new Date().toISOString() })
      .in("id", commentIdsForAction);
    setCommentsBusy(false);
    if (error) toast.error(error.message);
    else {
      setSelectedCommentIds(new Set());
      await queryClient.invalidateQueries({ queryKey: ["admin-comments"] });
      toast.success(
        isPublic ? "Comentarios visibles para el público." : "Comentarios ocultos para el público.",
      );
    }
  };

  const deleteSelectedComments = async () => {
    if (
      !commentIdsForAction.length ||
      !window.confirm(
        "¿Borrar los comentarios seleccionados? Las cabeceras borran su hilo completo.",
      )
    )
      return;
    setCommentsBusy(true);
    const { error } = await supabase.from("comments").delete().in("id", commentIdsForAction);
    setCommentsBusy(false);
    if (error) toast.error(error.message);
    else {
      setSelectedCommentIds(new Set());
      await queryClient.invalidateQueries({ queryKey: ["admin-comments"] });
      toast.success("Comentarios borrados.");
    }
  };

  const toggleCommentSelection = (id: string, checked: boolean) => {
    setSelectedCommentIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const cards = [
    { label: "Usuarios", value: stats?.users ?? 0, icon: Users },
    { label: "Viajes", value: stats?.trips ?? 0, icon: Plane },
    { label: "Ciudades", value: stats?.cities ?? 0, icon: MapPin },
    { label: "Fotos", value: stats?.photos ?? 0, icon: ImageIcon },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-primary" />
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
            Administración
          </p>
          <h1 className="font-display text-4xl font-bold">Panel admin</h1>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <c.icon className="h-5 w-5 text-primary" />
            <p className="mt-3 font-display text-3xl font-bold">{c.value}</p>
            <p className="text-sm text-muted-foreground">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Últimos viajes</h2>
            <SectionToggle section="recent-trips" />
          </div>
          {!collapsedSections["recent-trips"] && (
            <ul className="mt-4 divide-y divide-border text-sm">
              {recent?.trips.map((t: any) => (
                <li key={t.id} className="flex justify-between py-2.5">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.status} · {new Date(t.created_at).toLocaleDateString()}
                  </span>
                </li>
              )) ?? <li className="py-2 text-muted-foreground">—</li>}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Todos los usuarios</h2>
            <SectionToggle section="all-users" />
          </div>
          {!collapsedSections["all-users"] && (
            <ul className="mt-4 divide-y divide-border text-sm">
              {(allUsers ?? []).map((user) => (
                <li key={user.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate font-medium">
                    {user.display_name ?? user.email ?? "-"}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    {new Date(user.created_at).toLocaleDateString()}
                    <button
                      type="button"
                      disabled={!user.requestId}
                      onClick={() =>
                        toggleUserAuthorization({ id: user.requestId ?? "", status: user.status })
                      }
                      className={
                        user.status === "approved"
                          ? "rounded-full bg-green-100 px-2 py-1 font-medium text-green-700 disabled:opacity-50"
                          : "rounded-full bg-red-100 px-2 py-1 font-medium text-red-700 disabled:opacity-50"
                      }
                    >
                      {user.status === "approved" ? "Autorizado" : "No autorizado"}
                    </button>
                    <label
                      className="inline-flex items-center gap-1.5 whitespace-nowrap"
                      title="Permitir uso de IA"
                    >
                      <input
                        type="checkbox"
                        checked={user.can_use_ai}
                        disabled={user.status !== "approved"}
                        onChange={(event) => void toggleAiPermission(user.id, event.target.checked)}
                      />
                      IA
                    </label>
                  </span>
                </li>
              ))}
              {(!allUsers || allUsers.length === 0) && (
                <li className="py-2 text-muted-foreground">-</li>
              )}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Star className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-semibold">Lo destacado de la semana</h2>
          </div>
          <SectionToggle section="home-featured" />
        </div>
        {!collapsedSections["home-featured"] && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              En cada destacado, filtra por categoría —viaje, ciudad, lugar, fotografía o Instagram—
              y busca por nombre, ciudad o país. Pulsa un resultado para asignarlo.
            </p>
            {featuredOptionsData && featuredOptionsData.failedCategories.length > 0 && (
              <p className="mt-2 text-sm text-destructive">
                No se pudieron cargar: {featuredOptionsData.failedCategories.join(", ")}. El resto
                de categorías sí está disponible.
              </p>
            )}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((slot) => (
                <FeaturedContentPicker
                  key={slot}
                  slot={slot}
                  options={featuredOptions}
                  current={(featuredContent as any[]).find((item) => item.slot === slot)}
                  assignedSlots={featuredAssignedSlots}
                  loading={featuredOptionsLoading}
                  onSave={saveFeatured}
                />
              ))}
            </div>
          </>
        )}
      </section>

      <HomePageSettings />

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MessageCircle className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-semibold">Comentarios públicos</h2>
          </div>
          <SectionToggle section="comments" />
        </div>
        {!collapsedSections.comments && (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Gestiona comentarios y sus hilos.</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={commentsBusy || !commentIdsForAction.length}
                  onClick={() => void updateSelectedComments(false)}
                >
                  <EyeOff className="h-4 w-4" /> Ocultar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={commentsBusy || !commentIdsForAction.length}
                  onClick={() => void updateSelectedComments(true)}
                >
                  <Eye className="h-4 w-4" /> Mostrar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={commentsBusy || !commentIdsForAction.length}
                  onClick={() => void deleteSelectedComments()}
                >
                  <Trash2 className="h-4 w-4" /> Borrar
                </Button>
              </div>
            </div>
            <div className="mt-4 grid gap-4 rounded-xl border border-border bg-secondary/20 p-4 md:grid-cols-2">
              <label className="text-sm font-medium">
                Número de líneas de me gusta a mostrar
                <select
                  value={String((homeMediaSettings as any)?.comments_likes_rows ?? 1)}
                  onChange={(event) =>
                    void setCommentsDisplaySetting({
                      comments_likes_rows: Number(event.target.value),
                    })
                  }
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 font-normal"
                >
                  <option value="0">0</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="-1">Todas</option>
                </select>
              </label>
              <label className="flex items-center gap-2 self-end text-sm font-medium">
                <input
                  type="checkbox"
                  checked={Boolean((homeMediaSettings as any)?.comments_hide_comments)}
                  onChange={(event) =>
                    void setCommentsDisplaySetting({ comments_hide_comments: event.target.checked })
                  }
                />
                Ocultar los comentarios
              </label>
            </div>
            <div className="mt-4 flex items-center gap-2 border-b border-border pb-3 text-sm">
              <input
                type="checkbox"
                checked={comments.length > 0 && selectedCommentIds.size === comments.length}
                onChange={(event) =>
                  setSelectedCommentIds(
                    event.target.checked
                      ? new Set(comments.map((comment) => comment.id))
                      : new Set(),
                  )
                }
              />
              Seleccionar todos ({comments.length})
              {selectedCommentIds.size > 0 && (
                <span className="text-muted-foreground">
                  · Afecta a {commentIdsForAction.length} comentarios
                </span>
              )}
            </div>
            <div className="mt-3 divide-y divide-border rounded-xl border border-border">
              {comments.map((comment) => (
                <label
                  key={comment.id}
                  className="flex cursor-pointer items-start gap-3 p-3 text-sm hover:bg-secondary/30"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selectedCommentIds.has(comment.id)}
                    onChange={(event) => toggleCommentSelection(comment.id, event.target.checked)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <strong>{comment.author_name}</strong>
                      <span className="text-xs text-muted-foreground">
                        {new Date(comment.created_at).toLocaleString("es-ES")}
                      </span>
                      {comment.parent_id && (
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">
                          Respuesta
                        </span>
                      )}
                      <span
                        className={
                          comment.is_public
                            ? "rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700"
                            : "rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700"
                        }
                      >
                        {comment.is_public ? "Visible" : "Oculto"}
                      </span>
                    </span>
                    <span className="mt-1 block whitespace-pre-wrap text-muted-foreground">
                      {comment.body}
                    </span>
                    {(comment.city_id || comment.trip_id || comment.place_id) && (
                      <span className="mt-1 block text-xs text-primary">
                        Asociado a{" "}
                        {comment.city_id
                          ? "una ciudad"
                          : comment.trip_id
                            ? "un viaje"
                            : "un lugar imprescindible"}
                      </span>
                    )}
                  </span>
                </label>
              ))}
              {comments.length === 0 && (
                <p className="p-5 text-sm text-muted-foreground">Todavía no hay comentarios.</p>
              )}
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ImageIcon className="h-5 w-5 text-primary" />
          <h2 className="mr-auto font-display text-xl font-semibold">
            Contenido de la pantalla de inicio y guía
          </h2>
          <SectionToggle section="home-content" />
        </div>
        {!collapsedSections["home-content"] && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Carga una imagen o un vídeo y decide si se muestra al entrar en la aplicación.
            </p>
            <label className="mt-4 flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={Boolean(homeMediaSettings?.button_pulse)}
                onChange={(event) => setGlobalButtonPulse(event.target.checked)}
              />
              Efecto rojo parpadeante
            </label>

            <div className="mt-5 grid gap-4 rounded-xl border border-border bg-background/50 p-4 md:grid-cols-3">
              <label className="text-sm font-medium">
                Literal del botón
                <input
                  value={homeMediaSettings?.welcome_button_label ?? "Mensaje de bienvenida"}
                  onChange={(event) =>
                    queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
                      current ? { ...current, welcome_button_label: event.target.value } : current,
                    )
                  }
                  onBlur={(event) =>
                    void setWelcomeContent({
                      welcome_button_label: event.target.value.trim() || "Mensaje de bienvenida",
                    })
                  }
                  className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  maxLength={80}
                />
              </label>
              <label className="text-sm font-medium">
                Tipo de contenido
                <select
                  value={
                    (homeMediaSettings?.welcome_content_type as WelcomeContentType | undefined) ??
                    "home_media"
                  }
                  onChange={(event) =>
                    void setWelcomeContent({
                      welcome_content_type: event.target.value as WelcomeContentType,
                      welcome_content_id: null,
                    })
                  }
                  className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="home_media">Contenido almacenado</option>
                  <option value="route">Ruta de pantalla p�blica</option>
                  <option value="trip">Viaje público</option>
                  <option value="city">Ciudad pública</option>
                  <option value="place">Lugar imprescindible</option>
                  <option value="photo">Fotografía pública</option>
                  <option value="instagram">Post de Instagram público</option>
                </select>
              </label>
              {welcomeType === "route" ? (
                <>
                  <label className="text-sm font-medium">
                    Ruta p�blica
                    <input
                      value={homeMediaSettings?.welcome_route ?? ""}
                      onChange={(event) =>
                        queryClient.setQueryData(["admin-home-media-settings"], (current: any) =>
                          current ? { ...current, welcome_route: event.target.value } : current,
                        )
                      }
                      onBlur={(event) => {
                        const route = event.target.value.trim();
                        const format = homeMediaSettings?.welcome_route_format ?? "internal";
                        const valid = format === "internal"
                          ? /^\/(?!\/|admin(?:\/|$)|login(?:\/|$)|_authenticated(?:\/|$)|api(?:\/|$))/.test(route)
                          : /^https?:\/\//i.test(route);
                        if (route && !valid) {
                          toast.error(format === "internal" ? "Introduce una ruta p�blica que empiece por / y no sea privada." : "Introduce una URL p�blica v�lida.");
                          return;
                        }
                        void setWelcomeContent({ welcome_route: route || null });
                      }}
                      placeholder="/explore/countries"
                      className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      Debe apuntar a una pantalla p�blica, por ejemplo /explore/countries.
                    </span>
                  </label>
                  <label className="text-sm font-medium">
                    Formato de ruta
                    <select
                      value={homeMediaSettings?.welcome_route_format ?? "internal"}
                      onChange={(event) =>
                        void setWelcomeContent({
                          welcome_route_format: event.target.value as "internal" | "url",
                        })
                      }
                      className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value="internal">Ruta interna p�blica</option>
                      <option value="url">URL p�blica</option>
                    </select>
                  </label>
                </>
              ) : welcomeType !== "home_media" && (
                <label className="text-sm font-medium">
                  Elemento
                  <select
                    value={homeMediaSettings.welcome_content_id ?? ""}
                    onChange={(event) =>
                      void setWelcomeContent({ welcome_content_id: event.target.value || null })
                    }
                    className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">
                      {welcomeTargetsLoading ? "Cargando elementos..." : "Selecciona un elemento"}
                    </option>
                    {(welcomeTargets as any[]).map((item: any) => (
                      <option key={item.id} value={item.id}>
                        {item.name ?? item.caption ?? item.site_name ?? "Sin nombre"}
                        {item.country
                          ? ` · ${item.country}`
                          : item.city_name
                            ? ` · ${item.city_name}`
                            : ""}
                      </option>
                    ))}
                  </select>
                  {welcomeTargetsError && (
                    <span className="mt-1 block text-xs text-destructive">
                      No se pudieron cargar los elementos públicos.
                    </span>
                  )}
                  {!welcomeTargetsLoading &&
                    !welcomeTargetsError &&
                    welcomeTargets.length === 0 && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        No hay elementos públicos disponibles.
                      </span>
                    )}
                </label>
              )}
              {welcomeType === "home_media" && (
                <p className="self-end text-xs text-muted-foreground">
                  Usa las casillas "Inicio" de los contenidos almacenados para elegir el contenido
                  actual.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
              <label className="flex-1 text-sm font-medium">
                Archivo
                <input
                  type="file"
                  accept="image/*,video/*,application/pdf,.pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,.ppt,.pptx"
                  onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)}
                  className="mt-2 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  Imagen, vídeo, PDF o PowerPoint de hasta 50 MB.
                </span>
              </label>
              <Button
                type="button"
                onClick={uploadHomeMedia}
                disabled={uploadingMedia || !mediaFile}
              >
                <Upload className="h-4 w-4" /> {uploadingMedia ? "Guardando…" : "Guardar contenido"}
              </Button>
            </div>

            {homeMedia && homeMedia.length > 0 && (
              <div className="mt-6 divide-y divide-border rounded-xl border border-border">
                {homeMedia.slice(0, 10).map((media) => (
                  <div
                    key={media.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {media.media_type === "video" ? (
                        <Video className="h-4 w-4 shrink-0 text-primary" />
                      ) : media.media_type === "pdf" ? (
                        <FileText className="h-4 w-4 shrink-0 text-primary" />
                      ) : media.media_type === "powerpoint" ? (
                        <Presentation className="h-4 w-4 shrink-0 text-primary" />
                      ) : (
                        <ImageIcon className="h-4 w-4 shrink-0 text-primary" />
                      )}
                      <span className="truncate">
                        {media.media_type === "pdf"
                          ? "PDF"
                          : media.media_type === "powerpoint"
                            ? "PowerPoint"
                            : media.media_type === "video"
                              ? "Vídeo"
                              : "Imagen"}{" "}
                        · {new Date(media.created_at).toLocaleString()}
                      </span>
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="flex items-center gap-2">
                        Canales
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={
                              media.display_target === "web" || media.display_target === "both"
                            }
                            onChange={(event) =>
                              setHomeMediaTarget(
                                media.id,
                                event.target.checked
                                  ? media.display_target === "mobile"
                                    ? "both"
                                    : "web"
                                  : media.display_target === "both"
                                    ? "mobile"
                                    : "mobile",
                              )
                            }
                          />{" "}
                          Web
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={
                              media.display_target === "mobile" || media.display_target === "both"
                            }
                            onChange={(event) =>
                              setHomeMediaTarget(
                                media.id,
                                event.target.checked
                                  ? media.display_target === "web"
                                    ? "both"
                                    : "mobile"
                                  : media.display_target === "both"
                                    ? "web"
                                    : "web",
                              )
                            }
                          />{" "}
                          Móvil
                        </label>
                      </span>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={media.show_on_home}
                          onChange={(event) =>
                            setHomeMediaDestination(media.id, "show_on_home", event.target.checked)
                          }
                        />{" "}
                        Inicio
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={media.show_in_guide}
                          onChange={(event) =>
                            setHomeMediaDestination(media.id, "show_in_guide", event.target.checked)
                          }
                        />{" "}
                        Guía
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteHomeMedia(media)}
                        aria-label="Borrar contenido"
                        title="Borrar contenido"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <label className="mt-5 flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={Boolean((homeMediaSettings as any)?.icon_menu_pulse)}
                onChange={(event) => void setIconMenuPulse(event.target.checked)}
              />
              Activar efecto cambio de color rotativo en el menú de iconos de la página de inicio
            </label>
            <div className="mt-4 grid gap-3 rounded-xl border border-border bg-background/50 p-4 text-sm md:grid-cols-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean((homeMediaSettings as any)?.floating_back_enabled)}
                  onChange={(event) =>
                    void setFloatingHeaderSetting("floating_back_enabled", event.target.checked)
                  }
                />
                Mostrar flecha atrás flotante al desplazarse en la versión pública
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean((homeMediaSettings as any)?.floating_home_enabled)}
                  onChange={(event) =>
                    void setFloatingHeaderSetting("floating_home_enabled", event.target.checked)
                  }
                />
                Mostrar brújula y “Travesías” flotante al desplazarse en la versión pública
              </label>
            </div>
          </>
        )}
      </section>

      <NotificationSettings />

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Globe2 className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-semibold">Parámetros Datos País</h2>
          </div>
          <SectionToggle section="country-data" />
        </div>
        {!collapsedSections["country-data"] && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Configura las figuras que aparecen en la vista Datos, separando web y móvil.
            </p>
            <div className="mt-4 flex flex-wrap gap-6 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean((homeMediaSettings as any)?.hide_country_data)}
                  onChange={(event) => void setCountryDataVisibility(event.target.checked)}
                />
                Ocultar pestaña datos
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={homeMediaSettings?.show_country_figures_web !== false}
                  onChange={(event) => void setCountryFigureVisibility("web", event.target.checked)}
                />
                Mostrar figuras en datos · Web
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={homeMediaSettings?.show_country_figures_mobile !== false}
                  onChange={(event) =>
                    void setCountryFigureVisibility("mobile", event.target.checked)
                  }
                />
                Mostrar figuras en datos · Móvil
              </label>
            </div>
            <div className="mt-5 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-secondary/40 text-left">
                  <tr>
                    <th className="p-3 font-medium">País</th>
                    <th className="p-3 font-medium">Icono 1</th>
                    <th className="p-3 font-medium">Icono 2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(countrySources ?? []).map(({ key, country }) => {
                    const settings = ((homeMediaSettings as any)?.country_figure_icons ??
                      {}) as CountryFigureSettings;
                    const values = Object.prototype.hasOwnProperty.call(settings, key)
                      ? (settings[key] ?? [])
                      : countryFigureValues(country);
                    return (
                      <tr key={key}>
                        <td className="p-3 font-medium">{country}</td>
                        {[0, 1].map((slot) => (
                          <td className="p-3" key={slot}>
                            <select
                              value={values[slot] ?? ""}
                              onChange={(event) =>
                                void setCountryFigureIcon(
                                  country,
                                  slot as 0 | 1,
                                  event.target.value,
                                )
                              }
                              className="w-full rounded-md border border-input bg-background px-3 py-2 text-2xl"
                              aria-label={`${country}: icono ${slot + 1}`}
                            >
                              <option value="">Ninguno</option>
                              {COUNTRY_FIGURE_OPTIONS.map((icon) => (
                                <option key={icon} value={icon}>
                                  {icon}
                                </option>
                              ))}
                            </select>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {(!countrySources || countrySources.length === 0) && (
                    <tr>
                      <td colSpan={3} className="p-4 text-center text-muted-foreground">
                        No hay países registrados en viajes o ciudades.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">
            Contenido multimedia de los lugares
          </h2>
          <SectionToggle section="place-media" />
        </div>
        {!collapsedSections["place-media"] && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Controla qué contenido asociado a cada lugar aparece en sus cuadros.
            </p>
            <div className="mt-4 flex flex-wrap gap-6 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={(homeMediaSettings as any)?.show_place_photos !== false}
                  onChange={(event) =>
                    void setPlaceMediaVisibility("show_place_photos", event.target.checked)
                  }
                />
                Mostrar fotografías de lugar
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={(homeMediaSettings as any)?.show_place_posts !== false}
                  onChange={(event) =>
                    void setPlaceMediaVisibility("show_place_posts", event.target.checked)
                  }
                />
                Mostrar post de lugar
              </label>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
