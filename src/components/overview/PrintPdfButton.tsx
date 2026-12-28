import { useEffect, useRef, useState } from "react";
import { Eye, Loader2, Printer, Share } from "lucide-react";
import { toast } from "sonner";
import { generatePagePdf, shareOrDownloadPagePdf, type GeneratedPagePdf } from "@/lib/page-pdf";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function isTouchDevice() {
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
}

interface ReadyPdf extends GeneratedPagePdf {
  url: string;
}

export function PrintPdfButton({ title }: { title: string }) {
  const [busy, setBusy] = useState(false);
  const [readyPdf, setReadyPdf] = useState<ReadyPdf | null>(null);
  const [sharing, setSharing] = useState(false);
  const revokeTimers = useRef<number[]>([]);

  useEffect(() => {
    const timers = revokeTimers.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const scheduleRevoke = (url: string) => {
    // Retraso amplio: si el PDF se abrió en otra pestaña, revocar al instante
    // puede dejarla en blanco en Safari.
    const timer = window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    revokeTimers.current.push(timer);
  };

  const closeDialog = () => {
    if (readyPdf) scheduleRevoke(readyPdf.url);
    setReadyPdf(null);
  };

  const createPdf = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (isTouchDevice()) {
        // Móvil, en dos toques: este toque solo genera. La entrega espera al
        // diálogo, porque Safari iOS rechaza compartir fuera de la
        // activación transitoria del toque que lo pide.
        const generated = await generatePagePdf(title, { mobile: true });
        setReadyPdf({ ...generated, url: URL.createObjectURL(generated.blob) });
      } else {
        const result = await shareOrDownloadPagePdf(title);
        toast.success(result === "shared" ? "PDF compartido" : "PDF descargado");
      }
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") {
        console.error("No se pudo crear el PDF", error);
        toast.error(error instanceof Error ? error.message : "No se pudo crear el PDF");
      }
    } finally {
      setBusy(false);
    }
  };

  const viewPdf = () => {
    if (!readyPdf) return;
    const opened = window.open(readyPdf.url, "_blank");
    if (!opened) toast.error("El navegador ha bloqueado la pestaña del PDF");
  };

  const sharePdf = async () => {
    if (!readyPdf || sharing) return;
    setSharing(true);
    try {
      if (navigator.share && navigator.canShare?.({ files: [readyPdf.file] })) {
        await navigator.share({ title, files: [readyPdf.file] });
        toast.success("PDF compartido");
        closeDialog();
      } else {
        const anchor = document.createElement("a");
        anchor.href = readyPdf.url;
        anchor.download = readyPdf.fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        toast.success("Descarga iniciada: revisa la carpeta Descargas");
        closeDialog();
      }
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") {
        // Cancelado por el usuario: no se ha guardado nada y el diálogo
        // sigue abierto por si quiere verlo o reintentarlo.
        toast("Compartir cancelado: el PDF no se ha guardado");
      } else {
        console.error("No se pudo compartir el PDF", error);
        toast.error("No se pudo compartir el PDF");
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={createPdf}
        disabled={busy}
        aria-label="Imprimir y compartir PDF"
        title="Imprimir y compartir PDF"
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:cursor-wait disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
      </button>
      {busy && (
        <div
          data-pdf-hide
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm text-background shadow-lg"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          Creando PDF…
        </div>
      )}
      <Dialog open={readyPdf !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>PDF listo</DialogTitle>
            <DialogDescription>
              Puedes verlo ahora o guardarlo y compartirlo donde quieras.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={viewPdf} className="w-full sm:w-auto">
              <Eye className="h-4 w-4" />
              Ver PDF
            </Button>
            <Button type="button" onClick={sharePdf} disabled={sharing} className="w-full sm:w-auto">
              {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share className="h-4 w-4" />}
              Guardar / compartir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
