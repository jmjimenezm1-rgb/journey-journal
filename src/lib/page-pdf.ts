import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

function slug(value: string) {
  return (value || "pagina").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

const PDF_SAFE_THEME = `
  :root, .dark {
    --cream: #fffaf0 !important;
    --clay: #f1e4d0 !important;
    --amber-accent: #d9942f !important;
    --sienna: #a84d2c !important;
    --ink: #3b241d !important;
    --background: #fffaf0 !important;
    --foreground: #3b241d !important;
    --card: #ffffff !important;
    --card-foreground: #3b241d !important;
    --popover: #ffffff !important;
    --popover-foreground: #3b241d !important;
    --primary: #a84d2c !important;
    --primary-foreground: #fffaf0 !important;
    --secondary: #f1e4d0 !important;
    --secondary-foreground: #633822 !important;
    --muted: #f1e4d0 !important;
    --muted-foreground: #806b5d !important;
    --accent: #d9942f !important;
    --accent-foreground: #3b241d !important;
    --destructive: #b94a35 !important;
    --destructive-foreground: #fffaf0 !important;
    --border: #dfcdb6 !important;
    --input: #e5d6c2 !important;
    --ring: #c4773f !important;
    --sidebar: #f5ead8 !important;
    --sidebar-foreground: #3b241d !important;
    --sidebar-primary: #a84d2c !important;
    --sidebar-primary-foreground: #fffaf0 !important;
    --sidebar-accent: #ead8bd !important;
    --sidebar-accent-foreground: #633822 !important;
    --sidebar-border: #dfcdb6 !important;
    --sidebar-ring: #c4773f !important;
    --surface: #f7eddd !important;
    --success: #4d8d68 !important;
    --warning: #d9942f !important;
    --gradient-primary: linear-gradient(135deg, #c4773f, #a84d2c) !important;
    --gradient-sunset: linear-gradient(135deg, #a84d2c, #c4773f, #d9942f) !important;
    --gradient-warm: linear-gradient(180deg, #fffaf0, #f1e4d0) !important;
    --shadow-warm: 0 10px 40px -12px rgba(168, 77, 44, 0.25) !important;
    --shadow-soft: 0 2px 12px -4px rgba(168, 77, 44, 0.12) !important;
  }
  .dark {
    --background: #2f211d !important;
    --foreground: #f5ead8 !important;
    --card: #3d2d27 !important;
    --card-foreground: #f5ead8 !important;
    --popover: #3d2d27 !important;
    --popover-foreground: #f5ead8 !important;
    --primary: #e0a34c !important;
    --primary-foreground: #2f211d !important;
    --secondary: #4a352c !important;
    --secondary-foreground: #f5ead8 !important;
    --muted: #4a352c !important;
    --muted-foreground: #c8ad91 !important;
    --accent: #b86b3e !important;
    --accent-foreground: #f5ead8 !important;
    --border: #665047 !important;
    --input: #70584d !important;
    --surface: #3a2a24 !important;
  }
`;

function replaceUnsupportedColors(value: string) {
  return value
    .replace(/color-mix\([^)]*(?:\([^)]*\)[^)]*)*\)/gi, "#a84d2c")
    .replace(/oklch\([^)]*\)/gi, "#a84d2c")
    .replace(/oklab\([^)]*\)/gi, "#a84d2c")
    .replace(/(?:lab|lch)\([^)]*\)/gi, "#a84d2c")
    .replace(/color\([^)]*\)/gi, "#a84d2c");
}

export async function shareOrDownloadPagePdf(title: string) {
  const root = document.body;
  const width = Math.max(root.scrollWidth, document.documentElement.scrollWidth, window.innerWidth);
  const height = Math.max(root.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);
  if (!width || !height) throw new Error("La pagina no tiene contenido para exportar");

  const stylesheetSources = await Promise.all(
    Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map(async (link) => {
      try {
        const response = await fetch(link.href, { credentials: "same-origin" });
        if (!response.ok) return null;
        return { href: link.href, css: replaceUnsupportedColors(await response.text()) };
      } catch {
        return null;
      }
    }),
  );
  const inlineStylesheets = stylesheetSources.filter(
    (source): source is { href: string; css: string } => source !== null,
  );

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
        inlineStylesheets.forEach(({ href, css }) => {
          clonedDocument.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach((link) => {
            if (link.href === href) link.remove();
          });
          const stylesheet = clonedDocument.createElement("style");
          stylesheet.textContent = css;
          clonedDocument.head.appendChild(stylesheet);
        });

        const safeTheme = clonedDocument.createElement("style");
        safeTheme.textContent = PDF_SAFE_THEME;
        clonedDocument.head.appendChild(safeTheme);

        clonedDocument.querySelectorAll("style").forEach((style) => {
          if (style.textContent) {
            style.textContent = replaceUnsupportedColors(style.textContent);
          }
        });

        clonedDocument.querySelectorAll("[style]").forEach((element) => {
          const style = element.getAttribute("style");
          if (style) element.setAttribute("style", replaceUnsupportedColors(style));
        });

        clonedDocument.querySelectorAll('[aria-label="Imprimir y compartir PDF"]').forEach((element: Element) => {
          if (element instanceof HTMLElement) element.style.display = "none";
        });
        clonedDocument.querySelectorAll("img").forEach((element: Element) => {
          if (element instanceof HTMLImageElement) element.loading = "eager";
        });
        clonedDocument.querySelectorAll("[fill], [stroke]").forEach((element: Element) => {
          for (const attribute of ["fill", "stroke"] as const) {
            const value = element.getAttribute(attribute);
            if (value && /oklch|oklab|lab\(|lch\(|color\(/i.test(value)) element.setAttribute(attribute, "#a84d2c");
          }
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
