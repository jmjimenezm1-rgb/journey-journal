import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HeicImage } from "@/components/HeicImage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { INSTAGRAM_EMBED_ALLOW, instagramEmbedUrl } from "@/lib/instagram";

export type ViewerMedia = {
  id: string;
  kind: "photo" | "instagram";
  storage_path?: string | null;
  url?: string | null;
  caption?: string | null;
};
type MediaViewerDialogProps = {
  items: ViewerMedia[];
  selectedId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function MediaViewerDialog({
  items,
  selectedId,
  open,
  onOpenChange,
}: MediaViewerDialogProps) {
  const [index, setIndex] = useState(
    Math.max(
      0,
      items.findIndex((item) => item.id === selectedId),
    ),
  );
  const [photoRatio, setPhotoRatio] = useState<number | null>(null);
  const current = items[index] ?? null;
  const isPhoto = current?.kind === "photo";
  const instagramUrl =
    current?.kind === "instagram" ? instagramEmbedUrl(current.url) : null;

  useEffect(() => {
    if (!open) return;
    const next = items.findIndex((item) => item.id === selectedId);
    if (next >= 0) setIndex(next);
  }, [open, selectedId, items]);
  useEffect(() => setPhotoRatio(null), [current?.id]);

  const move = (offset: number) => {
    if (items.length) setIndex((value) => (value + offset + items.length) % items.length);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={
          isPhoto && photoRatio
            ? {
                width: `min(calc(100vw - 1rem), calc((100dvh - 1rem) * ${photoRatio}))`,
                height: `min(calc(100dvh - 1rem), calc((100vw - 1rem) / ${photoRatio}))`,
              }
            : undefined
        }
        className={`flex min-w-0 max-w-none flex-col overflow-hidden p-2 sm:p-4 ${isPhoto ? "h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)]" : "h-[min(92dvh,902px)] w-[min(94vw,560px)] sm:h-[min(92dvh,946px)] sm:w-[min(78vw,680px)] lg:w-[min(62vw,760px)]"}`}
      >
        <DialogTitle className="sr-only">Visor multimedia</DialogTitle>
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-black/5">
          {current?.kind === "photo" && current.storage_path ? (
            <HeicImage
              storagePath={current.storage_path}
              alt={current.caption ?? "Fotografía ampliada"}
              loading="eager"
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image.naturalWidth && image.naturalHeight)
                  setPhotoRatio(image.naturalWidth / image.naturalHeight);
              }}
              className="block h-auto w-auto max-h-full max-w-full object-contain"
            />
          ) : current?.kind === "instagram" && instagramUrl ? (
            <div className="relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden bg-white">
              <iframe
                src={instagramUrl}
                title={current.caption ?? "Post de Instagram ampliado"}
                loading="eager"
                scrolling="yes"
                allow={INSTAGRAM_EMBED_ALLOW}
                allowFullScreen
                className="h-full min-h-0 w-full border-0 bg-white"
              />
            </div>
          ) : null}
          {items.length > 1 && (
            <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-4">
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label="Anterior"
                onClick={() => move(-1)}
                className="rounded-full bg-background/90 shadow-lg"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                aria-label="Siguiente"
                onClick={() => move(1)}
                className="rounded-full bg-background/90 shadow-lg"
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type MediaLightboxGridProps = { items: ViewerMedia[]; className?: string };
export function MediaLightboxGrid({ items, className = "" }: MediaLightboxGridProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <>
      <div className={`grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6 ${className}`}>
        {items.map((item) =>
          item.kind === "photo" ? (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className="group overflow-hidden rounded-xl border border-border bg-card text-left shadow-soft transition hover:ring-2 hover:ring-primary/50 focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {item.storage_path && (
                <HeicImage
                  storagePath={item.storage_path}
                  alt={item.caption ?? "Fotografía"}
                  className="aspect-square h-full w-full object-cover transition group-hover:scale-[1.02]"
                />
              )}
            </button>
          ) : (
            <div
              key={item.id}
              className="relative overflow-hidden rounded-xl border border-border bg-card p-2 text-left shadow-soft"
            >
              <iframe
                src={instagramEmbedUrl(item.url) ?? undefined}
                title={item.caption ?? "Instagram"}
                loading="lazy"
                scrolling="no"
                className="h-[360px] w-full border-0 bg-white"
              />
              <button
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="absolute bottom-12 left-[16%] right-[16%] top-2 z-10 cursor-zoom-in"
                aria-label="Ampliar post de Instagram"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedId(item.id)}
                className="mt-2 w-full"
              >
                Ampliar post
              </Button>
            </div>
          ),
        )}
      </div>
      <MediaViewerDialog
        items={items}
        selectedId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </>
  );
}
