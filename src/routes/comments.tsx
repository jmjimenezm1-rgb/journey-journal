import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircle, Reply, Send, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/comments")({
  validateSearch: (search: Record<string, unknown>) => ({
    cityId: typeof search.cityId === "string" ? search.cityId : undefined,
    tripId: typeof search.tripId === "string" ? search.tripId : undefined,
  }),
  head: () => ({ meta: [{ title: "Comentarios · Travesías" }] }),
  component: CommentsPage,
});

type CommentRow = Tables<"comments">;
type TargetType = "city" | "trip" | "place" | "photo" | "instagram";
type TargetOption = { id: string; name: string; detail: string; type: TargetType };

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
        .select("*")
        .eq("is_public", true)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: targets = [], isLoading: targetsLoading } = useQuery<TargetOption[]>({
    queryKey: ["public-comment-targets"],
    queryFn: async () => {
      const [cities, trips, places] = await Promise.all([
        supabase.from("cities").select("id,name,country").eq("visibility", "public").order("name"),
        supabase.from("trips").select("id,name,countries").eq("visibility", "public").order("name"),
        supabase
          .from("places")
          .select("id,name,city_id")
          .eq("visibility", "public")
          .eq("relevance", "imprescindible")
          .order("name"),
      ]);
      if (cities.error) throw cities.error;
      if (trips.error) throw trips.error;
      if (places.error) throw places.error;
      return [
        ...(cities.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: item.country ?? "Ciudad pública",
          type: "city" as const,
        })),
        ...(trips.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: "Viaje público",
          type: "trip" as const,
        })),
        ...(places.data ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          detail: "Lugar imprescindible público",
          type: "place" as const,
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
      <SiteHeader showBack backClassName="border-primary/40 text-primary hover:bg-primary/10" />
      <main className="container mx-auto max-w-5xl px-6 pb-12 pt-28">
        <button
          type="button"
          onClick={() => window.history.back()}
          className="mb-5 inline-flex items-center gap-2 rounded-md border border-primary/40 px-3 py-2 text-sm text-primary transition hover:bg-primary/10"
          aria-label="Volver a la pantalla anterior"
        >
          <ArrowLeft className="h-4 w-4" /> Volver
        </button>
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

        <section className="space-y-5">
          <h2 className="font-display text-2xl font-semibold">Comentarios de la comunidad</h2>
          {commentsLoading ? (
            <p className="text-muted-foreground">Cargando comentarios…</p>
          ) : roots.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
              Todavía no hay comentarios. Sé la primera persona en dejar uno.
            </p>
          ) : (
            roots.map((comment) => (
              <article
                key={comment.id}
                className="rounded-2xl border border-border bg-card p-5 shadow-soft"
              >
                <CommentHeader comment={comment} target={targetForComment(comment)} />
                <p className="mt-4 whitespace-pre-wrap text-foreground/90">{comment.body}</p>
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
              </article>
            ))
          )}
        </section>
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
          {target.name}
        </span>
      )}
    </div>
  );
}
