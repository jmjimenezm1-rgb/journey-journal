import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

function slug(value: string) {
  return (value || "pagina").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function shareOrDownloadPagePdf(title: string) {
  const canvas = await html2canvas(document.body, {
    backgroundColor: "#ffffff",
    scale: Math.min(window.devicePixelRatio || 1, 2),
    useCORS: true,
    logging: false,
    windowWidth: document.documentElement.scrollWidth,
    windowHeight: document.documentElement.scrollHeight,
  });
  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imageHeight = (canvas.height * pageWidth) / canvas.width;
  const image = canvas.toDataURL("image/jpeg", 0.92);

  for (let offset = 0; offset < imageHeight; offset += pageHeight) {
    if (offset > 0) pdf.addPage();
    pdf.addImage(image, "JPEG", 0, -offset, pageWidth, imageHeight);
  }

  const fileName = `${slug(title)}.pdf`;
  const blob = pdf.output("blob");
  const file = new File([blob], fileName, { type: "application/pdf" });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ title, files: [file] });
    return "shared" as const;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
  return "downloaded" as const;
}
