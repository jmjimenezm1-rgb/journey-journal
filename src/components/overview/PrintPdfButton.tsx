import { useRef, useState } from "react";
import { Loader2, Printer, Share } from "lucide-react";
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

export function PrintPdfButton({ title }: { title: string }) {
  const [busy, setBusy] = useState(false);
  const [readyPdf, setReadyPdf] = useState<GeneratedPagePdf | null>(null);
  const [sharing, setSharing] = useState(false);
  const sharingRef = useRef(false);

  const closeDialog = () => setReadyPdf(null);

  const createPdf = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (isTouchDevice()) {
        // Móvil, en dos toques: este toque solo genera. La entrega espera al
        // diálogo, porque Safari iOS rechaza compartir fuera de la
        // activación transitoria del toque que lo pide.
        const generated = await generatePagePdf(title, { mobile: true });
        setReadyPdf(generated);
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

  const sharePdf = () => {
    if (!readyPdf || sharingRef.current) return;
    if (typeof navigator.share !== "function") {
      toast.error("Este navegador no permite guardar el PDF: no se ha guardado nada");
      return;
    }
    sharingRef.current = true;
    // Sin ningún await previo y solo con files: en iOS, compartir tras una
    // espera o con title/text junto al archivo puede hacer que la hoja no se
    // abra. No se usa canShare como puerta: en Safari puede devolver false
    // para un PDF que la hoja sí acepta; si share falla, se avisa del motivo.
    const sharePromise = navigator.share({ files: [readyPdf.file] });
    setSharing(true);
    sharePromise
      .then(() => {
        toast.success("PDF compartido");
        closeDialog();
      })
      .catch((error: unknown) => {
        const name = (error as DOMException)?.name;
        if (name === "AbortError") {
          toast("Compartir cancelado: el PDF no se ha guardado");
        } else {
          console.error("No se pudo compartir el PDF", error);
          const sizeMb = (readyPdf.file.size / 1_000_000).toFixed(1).replace(".", ",");
          toast.error(
            name === "NotAllowedError"
              ? "iOS no ha permitido abrir la hoja de compartir: el PDF no se ha guardado"
              : `No se pudo compartir el PDF (${sizeMb} MB): no se ha guardado nada`,
          );
        }
      })
      .finally(() => {
        sharingRef.current = false;
        setSharing(false);
      });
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
              Toca Guardar / compartir y elige «Guardar en Archivos» o dónde quieras enviarlo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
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
