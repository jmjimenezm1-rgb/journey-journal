import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type PublicTargetType = "trip" | "city" | "place" | "photo" | "instagram";

function getSessionKey() {
  const storageKey = "public-engagement-session";
  const existing = window.localStorage.getItem(storageKey);
  if (existing) return existing;
  const created = crypto.randomUUID();
  window.localStorage.setItem(storageKey, created);
  return created;
}

export function PublicEngagement({
  targetType,
  targetId,
  targetName,
  className = "",
}: {
  targetType: PublicTargetType;
  targetId: string;
  targetName: string;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const [sessionKey, setSessionKey] = useState("");
  const [commentOpen, setCommentOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const engagementRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSessionKey(getSessionKey()), []);

  useEffect(() => {
    const element = engagementRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { data } = useQuery({
    queryKey: ["public-engagement", targetType, targetId, sessionKey],
    enabled: Boolean(targetId && sessionKey && isVisible),
    queryFn: async () => {
      const table = supabase.from("content_likes" as any) as any;
      const [likes, comments] = await Promise.all([
        table.select("id,session_key").eq("target_type", targetType).eq("target_id", targetId),
        (supabase.from("comments") as any)
          .select("id", { count: "exact", head: true })
          .eq("is_public", true)
          .eq("target_type", targetType)
          .eq("target_id", targetId),
      ]);
      return {
        likes: likes.data?.length ?? 0,
        liked: Boolean(
          likes.data?.some((like: { session_key: string }) => like.session_key === sessionKey),
        ),
        comments: comments.count ?? 0,
      };
    },
  });

  const toggleLike = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!sessionKey) return;
    const table = supabase.from("content_likes" as any) as any;
    if (data?.liked) {
      await table
        .delete()
        .eq("target_type", targetType)
        .eq("target_id", targetId)
        .eq("session_key", sessionKey);
    } else {
      await table.insert({ target_type: targetType, target_id: targetId, session_key: sessionKey });
    }
    await queryClient.invalidateQueries({ queryKey: ["public-engagement", targetType, targetId] });
  };

  return (
    <>
      <div
        ref={engagementRef}
        className={`absolute left-3 top-3 z-30 flex items-center gap-1 ${className}`}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={(event) => void toggleLike(event)}
          aria-label={data?.liked ? "Quitar me gusta" : "Dar me gusta"}
          className={`inline-flex items-center gap-1 rounded-full border-0 bg-transparent px-1.5 py-1 text-xs shadow-none backdrop-blur-sm transition ${data?.likes ? "text-foreground/90" : "text-foreground/70"}`}
        >
          <Heart
            className={`h-4 w-4 ${data?.liked ? "fill-red-600 text-red-600" : "text-foreground/80"}`}
          />
          {Boolean(data?.likes) && (
            <span className="rounded-full bg-background/25 px-1">{data?.likes}</span>
          )}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setCommentOpen(true);
          }}
          aria-label={`Comentar sobre ${targetName}`}
          className="inline-flex items-center gap-1 rounded-full border-0 bg-transparent px-1.5 py-1 text-xs text-foreground/80 shadow-none backdrop-blur-sm transition hover:bg-background/15"
        >
          <MessageCircle className="h-4 w-4" />
          {Boolean(data?.comments) && (
            <span className="rounded-full bg-background/25 px-1">{data?.comments}</span>
          )}
        </button>
      </div>
      <Dialog open={commentOpen} onOpenChange={setCommentOpen}>
        <DialogContent
          className="max-w-2xl"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <DialogHeader>
            <DialogTitle>Comentario sobre {targetName}</DialogTitle>
          </DialogHeader>
          <PublicCommentForm
            targetType={targetType}
            targetId={targetId}
            onSubmitted={() => {
              setCommentOpen(false);
              void queryClient.invalidateQueries({
                queryKey: ["public-engagement", targetType, targetId],
              });
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function PublicCommentForm({
  targetType,
  targetId,
  onSubmitted,
}: {
  targetType: PublicTargetType;
  targetId: string;
  onSubmitted: () => void;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (!name.trim() || !body.trim()) return;
    setSaving(true);
    const payload: Record<string, unknown> = {
      author_name: name.trim(),
      body: body.trim(),
      is_public: true,
      target_type: targetType,
      target_id: targetId,
      city_id: targetType === "city" ? targetId : null,
      trip_id: targetType === "trip" ? targetId : null,
      place_id: targetType === "place" ? targetId : null,
    };
    const { error } = await supabase.from("comments").insert(payload as any);
    setSaving(false);
    if (error) {
      window.alert(error.message);
      return;
    }
    onSubmitted();
  };
  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium">
        Tu nombre
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 font-normal"
        />
      </label>
      <label className="block text-sm font-medium">
        Comentario
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={5000}
          rows={5}
          className="mt-1 block w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-normal"
        />
      </label>
      <div className="flex justify-end">
        <Button
          type="button"
          onClick={() => void submit()}
          disabled={saving || !name.trim() || !body.trim()}
        >
          <Send className="h-4 w-4" /> {saving ? "Publicando…" : "Publicar comentario"}
        </Button>
      </div>
    </div>
  );
}
