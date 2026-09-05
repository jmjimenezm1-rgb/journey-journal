import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

function slug(value: string) {
  return (value || "pagina").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function shareOrDownloadPagePdf(title: string) {
  const root = document.body;
  const width = Math.max(root.scrollWidth, document.documentElement.scrollWidth, window.innerWidth);
  const height = Math.max(root.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);
  if (!width || !height) throw new Error("La pagina no tiene contenido para exportar");

  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const pageCssHeight = Math.max(1, (pageHeight * width) / pageWidth);
  const pageCount = Math.ceil(height / pageCssHeight);
  const captureScale = Math.min(window.devicePixelRatio || 1, 1.5, 4096 / width);

  // Capture one A4-sized slice at a time to avoid oversized browser canvases.
  for (let page = 0; page < pageCount; page += 1) {
    const y = page * pageCssHeight;
    const sliceHeight = Math.min(pageCssHeight, height - y);
    const canvas = await html2canvas(root, {
      backgroundColor: "#ffffff",
      scale: Math.max(0.5, captureScale),
      useCORS: true,
      allowTaint: false,
      imageTimeout: 15000,
      logging: false,
      width,
      height: sliceHeight,
      windowWidth: width,
      windowHeight: sliceHeight,
      x: 0,
      y,
      scrollX: 0,
      scrollY: -y,
      onclone: (clonedDocument: Document) => {
        clonedDocument.querySelectorAll('[aria-label="Imprimir y compartir PDF"]').forEach((element: Element) => {
          if (element instanceof HTMLElement) element.style.display = "none";
        });
        clonedDocument.querySelectorAll("img").forEach((element: Element) => {
          if (element instanceof HTMLImageElement) element.loading = "eager";
        });
      },
    });
    if (!canvas.width || !canvas.height) throw new Error(`No se pudo capturar la pagina ${page + 1}`);
    if (page > 0) pdf.addPage();
    pdf.addImage(canvas, "JPEG", 0, 0, pageWidth, (canvas.height * pageWidth) / canvas.width);
  }

  const fileName = `${slug(title)}.pdf`;
  const blob = pdf.output("blob");
  const file = new File([blob], fileName, { type: "application/pdf" });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title, files: [file] });
      return "shared" as const;
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") throw error;
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return "downloaded" as const;
}
