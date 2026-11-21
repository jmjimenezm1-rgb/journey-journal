import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Reply, Send, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HeicImage } from "@/components/HeicImage";
import { MediaViewerDialog } from "@/components/MediaViewer";

export const Route = createFileRoute("/comments")({
  validateSearch: (search: Record<string, unknown>) => ({
    cityId: typeof search.cityId === "string" ? search.cityId : undefined,
    tripId: typeof search.tripId === "string" ? search.tripId : undefined,
  }),
  head: () => ({ meta: [
    { title: "Comentarios · Travesías" },
    { name: "description", content: "Experiencias y comentarios de la comunidad viajera de Travesías." },
    { property: "og:title", content: "Comentarios · Travesías" },
    { property: "og:description", content: "Experiencias y comentarios de la comunidad viajera de Travesías." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: CommentsPage,
});

type CommentRow = Pick<Tables<"comments">,
  "id" | "parent_id" | "author_name" | "body" | "created_at" | "is_public" |
  "target_type" | "target_id" | "city_id" | "trip_id" | "place_id"
>;
type TargetType = "city" | "trip" | "place" | "photo" | "instagram";
type TargetMedia = {
  id: string;
  kind: "photo" | "instagram";
  storagePath?: string | null;
  url?: string | null;
};
type TargetOption = {
  id: string;
  name: string;
  detail: string;
  type: TargetType;
  media?: TargetMedia;
};

function CommentsPage() {
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const [authorName, setAuthorName] = useState("");
  const [body, setBody] = useState("");
  const [target, setTarget] = useState(() =>
    search.cityId ? `city:${search.cityId}` : search.tripId ? `trip:${search.tripId}` : "none",
  );
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [commentDialogOpen, setCommentDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const authorNameInputRef = useRef<HTMLInputElement>(null);

  const startReply = (commentId: string) => {
    setReplyTo(commentId);
    setCommentDialogOpen(true);
    requestAnimationFrame(() => {
      authorNameInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      authorNameInputRef.current?.focus();
    });
  };

  const { data: comments = [], isLoading: commentsLoading } = useQuery<CommentRow[]>({
    queryKey: ["public-comments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select("id,parent_id,author_name,body,created_at,is_public,target_type,target_id,city_id,trip_id,place_id")
        .eq("is_public", true)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: commentSettings } = useQuery({
    queryKey: ["public-comments-settings"],
    queryFn: async () => {
      const { data } = await (supabase.from("home_media_settings") as any)
        .select("comments_likes_rows,comments_hide_comments")
        .eq("id", true)
        .maybeSingle();
      return {
        rows: Number(data?.comments_likes_rows ?? 1),
        hideComments: Boolean(data?.comments_hide_comments),
      };
    },
  });

  const { data: targets = [], isLoading: targetsLoading } = useQuery<TargetOption[]>({
    queryKey: ["public-comment-targets"],
    queryFn: async () => {
      const [cities, trips, places, photos, instagram] = await Promise.all([
        supabase.from("cities").select("id,name,country").eq("visibility", "public").order("name"),
        supabase.from("trips").select("id,name,countries").eq("visibility", "public").order("name"),
        supabase
          .from("places")
          .select("id,name,city_id")
          .eq("visibility", "public")
          .eq("relevance", "imprescindible")
          .order("name"),
        supabase
          .from("photos")
          .select("id,caption,storage_path,trip_id,city_id,site_id,site_type,is_favorite,created_at")
          .eq("visibility", "public"),
        supabase
          .from("instagram_embeds")
          .select("id,caption,url,city_id,site_id,site_type,is_favorite,created_at")
          .eq("visibility", "public"),
      ]);
      if (cities.error) throw cities.error;
      if (trips.error) throw trips.error;
      if (places.error) throw places.error;
      if (photos.error) throw photos.error;
      if (instagram.error) throw instagram.error;
      const mediaByTarget = new Map<string, TargetMedia & { favorite: boolean; createdAt: string }>();
      const considerMedia = (
        key: string,
        media: TargetMedia & { favorite: boolean; createdAt: string },
      ) => {
        const current = mediaByTarget.get(key);
        if (
          !current ||
          Number(media.favorite) > Number(current.favorite) ||
          (media.favorite === current.favorite && media.createdAt > current.createdAt)
        ) {
          mediaByTarget.set(key, media);
        }
      };
      for (const row of photos.data ?? []) {
        const media = {
          id: row.id,
          kind: "photo" as const,
          storagePath: row.storage_path,
          favorite: Boolean(row.is_favorite),
          createdAt: row.created_at,
        };
        considerMedia(`photo:${row.id}`, media);
        if (row.city_id) considerMedia(`city:${row.city_id}`, media);
        if (row.trip_id) considerMedia(`trip:${row.trip_id}`, media);
        if (row.site_id && row.site_type === "place") considerMedia(`place:${row.site_id}`, media);
      }
      for (const row of instagram.data ?? []) {
        const media = {
          id: row.id,
          kind: "instagram" as const,
          url: row.url,
          favorite: Boolean(row.is_favorite),
          createdAt: row.created_at,
        };
        considerMedia(`instagram:${row.id}`, media);
        if (row.city_id) considerMedia(`city:${row.city_id}`, media);
        if (row.site_id && row.site_type === "place") considerMedia(`place:${row.site_id}`, media);
      }
      return [
        ...(cities.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: item.country ?? "Ciudad pública",
          type: "city" as const,
          media: mediaByTarget.get(`city:${item.id}`),
        })),
        ...(trips.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: "Viaje público",
          type: "trip" as const,
          media: mediaByTarget.get(`trip:${item.id}`),
        })),
        ...(places.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: "Lugar imprescindible público",
          type: "place" as const,
          media: mediaByTarget.get(`place:${item.id}`),
        })),
        ...(photos.data ?? []).map((item) => ({
          id: item.id,
          name: item.caption ?? "Fotograf�a",
          detail: "Fotograf�a p�blica",
          type: "photo" as const,
          media: mediaByTarget.get(`photo:${item.id}`),
        })),
        ...(instagram.data ?? []).map((item) => ({
          id: item.id,
          name: item.caption ?? "Publicaci�n de Instagram",
          detail: "Post de Instagram p�blico",
          type: "instagram" as const,
          media: mediaByTarget.get(`instagram:${item.id}`),
        })),
      ];
    },
  });

  const targetsByKey = useMemo(
    () => new Map(targets.map((item) => [`${item.type}:${item.id}`, item])),
    [targets],
  );
  const roots = useMemo(() => comments.filter((comment) => !comment.parent_id), [comments]);
  const repliesByParent = useMemo(() => {
    const grouped = new Map<string, CommentRow[]>();
    comments.forEach((comment) => {
      if (!comment.parent_id) return;
      const list = grouped.get(comment.parent_id) ?? [];
      list.push(comment);
      grouped.set(comment.parent_id, list);
    });
    return grouped;
  }, [comments]);

  const resolveCommentTarget = (comment: CommentRow) => {
    const extended = comment as CommentRow & {
      target_type?: TargetType;
      target_id?: string | null;
    };
    if (extended.target_type && extended.target_id) {
      return (
        targetsByKey.get(`${extended.target_type}:${extended.target_id}`) ?? {
          id: extended.target_id,
          name: extended.target_type === "photo" ? "Fotografía" : "Publicación de Instagram",
          detail: "Contenido público",
          type: extended.target_type,
        }
      );
    }
    if (comment.city_id) return targetsByKey.get(`city:${comment.city_id}`);
    if (comment.trip_id) return targetsByKey.get(`trip:${comment.trip_id}`);
    if (comment.place_id) return targetsByKey.get(`place:${comment.place_id}`);
    return undefined;
  };

  const commentGroups = useMemo(() => {
    const groups = new Map<string, CommentRow[]>();
    roots.forEach((comment) => {
      const target = resolveCommentTarget(comment);
      const key = target ? `${target.type}:${target.id}` : `unassigned:${comment.id}`;
      groups.set(key, [...(groups.get(key) ?? []), comment]);
    });
    return [...groups.entries()];
  }, [roots, targetsByKey]);

  const submitComment = async () => {
    const trimmedName = authorName.trim();
    const trimmedBody = body.trim();
    if (!trimmedName || !trimmedBody) return;
    setIsSubmitting(true);
    try {
      const selected = targetsByKey.get(target);
      const { error } = await supabase.from("comments").insert({
        author_name: trimmedName,
        body: trimmedBody,
        parent_id: replyTo,
        city_id: selected?.type === "city" ? selected.id : null,
        trip_id: selected?.type === "trip" ? selected.id : null,
        place_id: selected?.type === "place" ? selected.id : null,
        is_public: true,
      });
      if (error) throw error;
      setBody("");
      setReplyTo(null);
      setCommentDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["public-comments"] });
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo publicar el comentario.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const targetForComment = (comment: CommentRow) => {
    const extended = comment as CommentRow & {
      target_type?: TargetType;
      target_id?: string | null;
    };
    if (extended.target_type && extended.target_id) {
      return (
        targetsByKey.get(`${extended.target_type}:${extended.target_id}`) ?? {
          id: extended.target_id,
          name: extended.target_type === "photo" ? "Fotografía" : "Publicación de Instagram",
          detail: "Contenido público",
          type: extended.target_type,
        }
      );
    }
    if (comment.city_id) return targetsByKey.get(`city:${comment.city_id}`);
    if (comment.trip_id) return targetsByKey.get(`trip:${comment.trip_id}`);
    if (comment.place_id) return targetsByKey.get(`place:${comment.place_id}`);
    return undefined;
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader
        showBack
        brand={"Traves\u00edas"}
        brandClassName="text-foreground"
        backClassName="border-foreground/40 text-foreground hover:bg-foreground/10"
      />
      <main className="container mx-auto max-w-5xl px-6 pb-12 pt-28">
        <header className="mb-8 text-center">
          <MessageCircle className="mx-auto h-10 w-10 text-primary" />
          <p className="mt-3 text-xs font-medium uppercase tracking-[0.2em] text-primary">
            Comunidad
          </p>
          <h1 className="font-display text-4xl font-bold">Deja tus comentarios</h1>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
            Comparte una idea, una sugerencia o una experiencia con otros viajeros.
          </p>
        </header>

        <div className="mb-10 flex justify-end">
          <Button
            type="button"
            onClick={() => {
              setReplyTo(null);
              setCommentDialogOpen(true);
            }}
          >
            <MessageCircle className="h-4 w-4" /> Deja un nuevo comentario
          </Button>
        </div>

        <PopularCommentsStrip rows={commentSettings?.rows ?? 1} />

        <Dialog
          open={commentDialogOpen}
          onOpenChange={(open) => {
            setCommentDialogOpen(open);
            if (!open) setReplyTo(null);
          }}
        >
          <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="sr-only">
                {replyTo ? "Responder al comentario" : "Escribe un comentario"}
              </DialogTitle>
            </DialogHeader>
            <div className="rounded-2xl border border-border bg-card p-1 shadow-soft">
              <div className="mb-4 flex items-center gap-2 px-4 pt-4">
                <MessageCircle className="h-5 w-5 text-primary" />
                <h2 className="font-display text-xl font-semibold">
                  {replyTo ? "Responder al comentario" : "Escribe un comentario"}
                </h2>
                {replyTo && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setReplyTo(null)}
                  >
                    <X className="h-4 w-4" /> Cancelar respuesta
                  </Button>
                )}
              </div>
              <div className="grid gap-4 px-4 md:grid-cols-2">
                <label className="text-sm font-medium">
                  Tu nombre
                  <input
                    ref={authorNameInputRef}
                    value={authorName}
                    onChange={(event) => setAuthorName(event.target.value)}
                    maxLength={120}
                    placeholder="¿Cómo te llamas?"
                    className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 font-normal"
                  />
                </label>
                <label className="text-sm font-medium">
                  Asociar a un elemento público (opcional)
                  <select
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                    disabled={targetsLoading}
                    className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 font-normal"
                  >
                    <option value="none">Sin asociación</option>
                    <optgroup label="Ciudades">
                      {targets
                        .filter((item) => item.type === "city")
                        .map((item) => (
                          <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>
                            {item.name} · {item.detail}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Viajes">
                      {targets
                        .filter((item) => item.type === "trip")
                        .map((item) => (
                          <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>
                            {item.name}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Lugares imprescindibles">
                      {targets
                        .filter((item) => item.type === "place")
                        .map((item) => (
                          <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>
                            {item.name}
                          </option>
                        ))}
                    </optgroup>
                  </select>
                </label>
              </div>
              <label className="mt-4 block px-4 text-sm font-medium">
                Comentario
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={5000}
                  rows={4}
                  placeholder="Escribe aquí tu comentario…"
                  className="mt-1 block w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-normal"
                />
              </label>
              <div className="mt-4 flex justify-end px-4 pb-4">
                <Button
                  type="button"
                  onClick={() => void submitComment()}
                  disabled={isSubmitting || !authorName.trim() || !body.trim()}
                >
                  <Send className="h-4 w-4" />{" "}
                  {isSubmitting ? "Publicando…" : "Publicar comentario"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {!commentSettings?.hideComments && (
          <section className="space-y-5">
            <h2 className="font-display text-2xl font-semibold">
              Comentarios de nuestra comunidad
            </h2>
            {commentsLoading ? (
              <p className="text-muted-foreground">Cargando comentarios…</p>
            ) : roots.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                Todavía no hay comentarios. Sé la primera persona en dejar uno.
              </p>
            ) : (
              commentGroups.map(([groupKey, groupComments]) => {
                const groupTarget = targetForComment(groupComments[0]);
                return (
                  <div key={groupKey} className="space-y-3">
                    {groupTarget && (
                      <h3 className="text-sm font-semibold text-primary">
                        {groupTarget.type === "city"
                          ? "Ciudad"
                          : groupTarget.type === "trip"
                            ? "Viaje"
                            : groupTarget.type === "place"
                              ? "Lugar"
                              : groupTarget.type === "photo"
                                ? "Fotografía"
                                : "Post de Instagram"}
                        : {groupTarget.name}
                      </h3>
                    )}
                    {groupComments.map((comment) => (
                      <article
                        key={comment.id}
                        className="rounded-2xl border border-border bg-card p-5 shadow-soft"
                      >
                        <div className="flex items-start gap-4">
                          <CommentTargetPreview target={groupTarget ?? targetForComment(comment)} />
                          <div className="min-w-0 flex-1">
                            <CommentHeader
                              comment={comment}
                              target={groupTarget ?? targetForComment(comment)}
                            />
                            <p className="mt-4 whitespace-pre-wrap text-foreground/90">
                              {comment.body}
                            </p>
                            <div className="mt-4 flex justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => startReply(comment.id)}
                              >
                                <Reply className="h-4 w-4" /> Responder
                              </Button>
                            </div>
                            {(repliesByParent.get(comment.id) ?? []).length > 0 && (
                              <div className="mt-3 space-y-3 border-l-2 border-primary/20 pl-4">
                                {(repliesByParent.get(comment.id) ?? []).map((reply) => (
                                  <div key={reply.id} className="rounded-xl bg-secondary/35 p-4">
                                    <CommentHeader comment={reply} target={targetForComment(reply)} />
                                    <p className="mt-3 whitespace-pre-wrap text-sm text-foreground/85">
                                      {reply.body}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                );
              })
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function CommentHeader({ comment, target }: { comment: CommentRow; target?: TargetOption }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-semibold">{comment.author_name}</span>
      <time className="text-xs text-muted-foreground" dateTime={comment.created_at}>
        {new Date(comment.created_at).toLocaleString("es-ES")}
      </time>
      {target && (
        <span className="rounded-full bg-secondary px-2 py-1 text-xs text-muted-foreground">
          {target.type === "city" ? "Ciudad" : target.type === "trip" ? "Viaje" : "Lugar"}:{" "}
          <PublicTargetLink target={target} />
        </span>
      )}
    </div>
  );
}

function PublicTargetLink({
  target,
  className = "hover:text-primary hover:underline",
}: {
  target: Pick<TargetOption, "id" | "name" | "type">;
  className?: string;
}) {
  if (target.type === "city") {
    return (
      <Link to="/explore/cities/$id" params={{ id: target.id }} search={{ placeId: undefined }} className={className}>
        {target.name}
      </Link>
    );
  }
  if (target.type === "trip") {
    return (
      <Link to="/explore/trips/$id" params={{ id: target.id }} className={className}>
        {target.name}
      </Link>
    );
  }
  if (target.type === "place") {
    return (
      <Link to="/explore/essential-places" search={{ placeId: target.id, cityId: undefined }} className={className}>
        {target.name}
      </Link>
    );
  }
  return <span>{target.name}</span>;
}

function CommentTargetPreview({ target }: { target?: TargetOption }) {
  const [open, setOpen] = useState(false);
  const media = target?.media;
  if (!target || !media) return null;
  const viewerItem = {
    id: media.id,
    kind: media.kind,
    storage_path: media.kind === "photo" ? media.storagePath : undefined,
    url: media.kind === "instagram" ? media.url : undefined,
    caption: target.name,
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-secondary shadow-soft"
        aria-label={`Abrir imagen de ${target.name}`}
      >
        {media.kind === "instagram" && media.url ? (
          <iframe
            src={`${media.url.replace(/\/$/, "")}/embed`}
            title={target.name}
            loading="lazy"
            scrolling="no"
            className="pointer-events-none absolute inset-0 h-[145%] w-full -translate-y-[11mm] border-0 bg-white"
          />
        ) : media.storagePath ? (
          <HeicImage
            storagePath={media.storagePath}
            alt={target.name}
            className="h-full w-full object-cover"
          />
        ) : null}
      </button>
      <MediaViewerDialog
        items={[viewerItem]}
        selectedId={viewerItem.id}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

type PopularItem = {
  type: TargetType;
  id: string;
  name: string;
  likes: number;
  coverUrl?: string | null;
  storagePath?: string | null;
  url?: string | null;
};

function PopularCommentsStrip({ rows }: { rows: number }) {
  const [viewerItem, setViewerItem] = useState<PopularItem | null>(null);
  const { data: items = [] } = useQuery<PopularItem[]>({
    queryKey: ["public-popular-comments", rows],
    enabled: rows !== 0,
    queryFn: async () => {
      const { data: likes, error } = await (supabase as any)
        .from("content_likes")
        .select("target_type,target_id")
        .limit(10000);
      if (error) throw error;
      const counts = new Map<string, number>();
      for (const like of likes ?? []) {
        const key = `${like.target_type}:${like.target_id}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const grouped = new Map<string, any[]>();
      const [trips, cities, places, photos, instagram] = await Promise.all([
        supabase.from("trips").select("id,name,cover_url").eq("visibility", "public"),
        supabase.from("cities").select("id,name,cover_url").eq("visibility", "public"),
        supabase.from("places").select("id,name").eq("visibility", "public"),
        supabase
          .from("photos")
          .select("id,caption,storage_path,trip_id,city_id,site_id,site_type,is_cover,is_favorite")
          .eq("visibility", "public"),
        supabase.from("instagram_embeds").select("id,caption,url").eq("visibility", "public"),
      ]);
      const coverByTarget = new Map<string, string>();
      for (const photo of photos.data ?? []) {
        const row = photo as any;
        const keys = [
          row.trip_id ? `trip:${row.trip_id}` : null,
          row.city_id ? `city:${row.city_id}` : null,
          row.site_id && row.site_type === "place" ? `place:${row.site_id}` : null,
        ].filter(Boolean) as string[];
        for (const key of keys) {
          if (!coverByTarget.has(key) || row.is_cover || row.is_favorite) {
            coverByTarget.set(key, row.storage_path);
          }
        }
      }
      [
        ...(trips.data ?? []).map((item: any) => ({
          ...item,
          type: "trip",
          storage_path: coverByTarget.get(`trip:${item.id}`),
        })),
        ...(cities.data ?? []).map((item: any) => ({
          ...item,
          type: "city",
          storage_path: coverByTarget.get(`city:${item.id}`),
        })),
        ...(places.data ?? []).map((item: any) => ({
          ...item,
          type: "place",
          storage_path: coverByTarget.get(`place:${item.id}`),
        })),
        ...(photos.data ?? []).map((item: any) => ({ ...item, type: "photo" })),
        ...(instagram.data ?? []).map((item: any) => ({ ...item, type: "instagram" })),
      ].forEach((item: any) => {
        grouped.set(`${item.type}:${item.id}`, [item]);
      });
      return [...counts.entries()]
        .map(([key, count]) => {
          const item = grouped.get(key)?.[0];
          if (!item) return null;
          const [type] = key.split(":") as [TargetType];
          return {
            type,
            id: item.id,
            name:
              item.name ??
              item.caption ??
              (type === "instagram" ? "Post de Instagram" : "Fotografía"),
            likes: count,
            coverUrl: item.cover_url,
            storagePath: item.storage_path,
            url: item.url,
          } satisfies PopularItem;
        })
        .filter(Boolean)
        .sort((a, b) => (b as PopularItem).likes - (a as PopularItem).likes) as PopularItem[];
    },
  });
  if (rows === 0 || !items.length) return null;
  const visible = rows < 0 ? items : items.slice(0, rows * 6);
  return (
    <section className="mb-10">
      <h2 className="mb-3 font-display text-2xl font-semibold">
        Lo que más gusta en nuestra comunidad
      </h2>
      <div
        className={`grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 ${rows > 0 ? "overflow-hidden" : ""}`}
      >
        {visible.map((item) => (
          <div
            key={`${item.type}:${item.id}`}
            className="min-w-0 rounded-xl border border-border bg-card p-2 text-left shadow-soft transition hover:-translate-y-0.5 hover:shadow-warm"
          >
            <button
              type="button"
              onClick={() => setViewerItem(item)}
              className="mb-2 block aspect-[4/3] w-full overflow-hidden rounded-lg bg-secondary"
              aria-label={`Abrir ${item.name}`}
            >
              {item.type === "instagram" && item.url ? (
                <iframe
                  src={`${item.url.replace(/\/$/, "")}/embed`}
                  title={item.name}
                  loading="lazy"
                  scrolling="no"
                  className="pointer-events-none h-[calc(100%+13mm)] w-full -translate-y-[13mm] border-0 bg-white"
                />
              ) : item.storagePath ? (
                <HeicImage
                  storagePath={item.storagePath}
                  alt={item.name}
                  className="h-full w-full object-cover"
                />
              ) : item.coverUrl ? (
                <img src={item.coverUrl} alt={item.name} className="h-full w-full object-cover" />
              ) : null}
            </button>
            <p className="truncate text-xs font-medium" title={item.name}>
              <PublicTargetLink target={item} />
            </p>
            <p className="text-xs text-muted-foreground">♥ {item.likes}</p>
          </div>
        ))}
      </div>
      <MediaViewerDialog
        items={
          viewerItem
            ? [
                {
                  id: viewerItem.id,
                  kind: viewerItem.type === "instagram" ? "instagram" : "photo",
                  storage_path:
                    viewerItem.type === "instagram" ? undefined : viewerItem.storagePath,
                  url: viewerItem.type === "instagram" ? viewerItem.url : undefined,
                  caption: viewerItem.name,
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
    </section>
  );
}
