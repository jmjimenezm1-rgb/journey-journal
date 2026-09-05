import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { shareOrDownloadPagePdf } from "@/lib/page-pdf";

export function PrintPdfButton({ title }: { title: string }) {
  const [busy, setBusy] = useState(false);

  const createPdf = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await shareOrDownloadPagePdf(title);
      toast.success(result === "shared" ? "PDF compartido" : "PDF descargado");
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") {
        console.error("No se pudo crear el PDF", error);
        toast.error(error instanceof Error ? error.message : "No se pudo crear el PDF");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={createPdf}
      disabled={busy}
      aria-label="Imprimir y compartir PDF"
      title="Imprimir y compartir PDF"
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-input text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:cursor-wait disabled:opacity-50"
    >
      <Printer className="h-4 w-4" />
    </button>
  );
}
