import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

function slug(value: string) {
  return (value || "pagina").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function shareOrDownloadPagePdf(title: string) {
  const root = document.body;
  const width = Math.max(root.scrollWidth, document.documentElement.scrollWidth, window.innerWidth);
  const height = Math.max(root.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);
  if (!width || !height) throw new Error("La página no tiene contenido para exportar");

  // Limita la resolución para no superar el tamaño máximo de canvas del navegador.
  const maxCanvasDimension = 16000;
  const scale = Math.min(window.devicePixelRatio || 1, 2, maxCanvasDimension / width, maxCanvasDimension / height);
  const canvas = await html2canvas(root, {
    backgroundColor: "#ffffff",
    scale: Math.max(0.5, scale),
    useCORS: true,
    allowTaint: false,
    imageTimeout: 15000,
    logging: false,
    width,
    height,
    windowWidth: width,
    windowHeight: height,
    scrollX: 0,
    scrollY: 0,
    onclone: (clonedDocument: Document) => {
      clonedDocument.querySelectorAll('[aria-label="Imprimir y compartir PDF"]').forEach((element: Element) => {
        if (!(element instanceof HTMLElement)) return;
        element.style.display = "none";
      });
    },
  });
  if (!canvas.width || !canvas.height) throw new Error("No se pudo capturar la página");

  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const sourcePageHeight = Math.max(1, Math.floor((pageHeight * canvas.width) / pageWidth));

  for (let sourceY = 0, page = 0; sourceY < canvas.height; sourceY += sourcePageHeight, page += 1) {
    const sliceHeight = Math.min(sourcePageHeight, canvas.height - sourceY);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = sliceHeight;
    const context = slice.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la página del PDF");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, slice.width, slice.height);
    context.drawImage(canvas, 0, sourceY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
    const image = slice.toDataURL("image/jpeg", 0.9);
    if (page > 0) pdf.addPage();
    pdf.addImage(image, "JPEG", 0, 0, pageWidth, (sliceHeight * pageWidth) / canvas.width);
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
