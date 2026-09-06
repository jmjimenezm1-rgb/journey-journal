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

function instagramCoverUrl(value: string) {
  const match = value.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return match ? `https://www.instagram.com/${match[1]}/${match[2]}/media/?size=l` : null;
}

function instagramProxyUrl(value: string) {
  return `https://images.weserv.nl/?url=${encodeURIComponent(value)}`;
}

async function imageAsDataUrl(url: string) {
  try {
    const response = await fetch(instagramProxyUrl(url), { mode: "cors" });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function pdfRgb(value: string): [number, number, number] {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)];
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return [255, 250, 240];
}

export async function shareOrDownloadPagePdf(title: string) {
  const root = document.body;
  const width = Math.max(document.documentElement.clientWidth, window.innerWidth);
  const height = Math.max(root.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);
  if (!width || !height) throw new Error("La pagina no tiene contenido para exportar");
  const detectedBackground = getComputedStyle(document.body).backgroundColor;
  const pageBackground = detectedBackground && detectedBackground !== "rgba(0, 0, 0, 0)"
    ? replaceUnsupportedColors(detectedBackground)
    : "#fffaf0";
  const instagramCoverData = new Map<string, string>();
  const instagramUrls = Array.from(document.querySelectorAll<HTMLElement>(".instagram-media"))
    .map((element) => element.getAttribute("data-instgrm-permalink") || element.querySelector("a")?.href)
    .filter((value): value is string => Boolean(value));
  await Promise.all(instagramUrls.map(async (url) => {
    const cover = instagramCoverUrl(url);
    if (!cover) return;
    const dataUrl = await imageAsDataUrl(cover);
    if (dataUrl) instagramCoverData.set(url, dataUrl);
  }));

  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const pageCssHeight = Math.max(1, (pageHeight * width) / pageWidth);
  const captureScale = Math.min(window.devicePixelRatio || 1, 1.25, 2400 / width);
  const breakRegions: Array<{ top: number; bottom: number }> = [];
  const instagramLinks: Array<{ href: string; left: number; top: number; width: number; height: number }> = [];

  const canvas = await html2canvas(root, {
    backgroundColor: pageBackground,
    scale: Math.max(0.75, captureScale),
    useCORS: true,
    allowTaint: false,
    imageTimeout: 15000,
    logging: false,
    width,
    height,
    windowWidth: width,
    windowHeight: height,
    x: 0,
    y: 0,
    scrollX: 0,
    scrollY: 0,
    onclone: (clonedDocument: Document) => {
      clonedDocument.querySelectorAll("style").forEach((style) => {
        if (style.textContent) style.textContent = replaceUnsupportedColors(style.textContent);
      });
      Array.from(clonedDocument.styleSheets).forEach((stylesheet) => {
        try {
          const cssText = Array.from(stylesheet.cssRules)
            .map((rule) => rule.cssText)
            .join("\n");
          if (!cssText) return;

          const safeStylesheet = clonedDocument.createElement("style");
          safeStylesheet.textContent = replaceUnsupportedColors(cssText);
          stylesheet.ownerNode?.parentNode?.replaceChild(safeStylesheet, stylesheet.ownerNode);
        } catch {
          // La hoja puede ser externa y no exponer sus reglas al documento clonado.
        }
      });

      const safeTheme = clonedDocument.createElement("style");
      safeTheme.textContent = PDF_SAFE_THEME;
      clonedDocument.head.appendChild(safeTheme);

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

      clonedDocument.querySelectorAll("section").forEach((section) => {
        const rect = section.getBoundingClientRect();
        if (rect.height > 0) breakRegions.push({ top: rect.top, bottom: rect.bottom });
      });

      clonedDocument.querySelectorAll(".instagram-media").forEach((element) => {
        const href = element.getAttribute("data-instgrm-permalink") || element.querySelector("a")?.getAttribute("href");
        if (!href) return;
        const card = clonedDocument.createElement("a");
        card.href = href;
        card.target = "_blank";
        card.rel = "noopener noreferrer";
        card.style.display = "block";
        card.style.width = "100%";
        card.style.minHeight = "540px";
        card.style.padding = "0";
        card.style.overflow = "hidden";
        card.style.background = "#ffffff";
        card.style.border = "1px solid #dfcdb6";
        card.style.borderRadius = "12px";
        card.style.color = "#3b241d";
        card.style.textDecoration = "none";

        const imageUrl = instagramCoverUrl(href);
        if (imageUrl) {
          const image = clonedDocument.createElement("img");
          image.src = instagramCoverData.get(href) ?? imageUrl;
          image.crossOrigin = "anonymous";
          image.alt = "Imagen de portada del post de Instagram";
          image.loading = "eager";
          image.style.display = "block";
          image.style.width = "100%";
          image.style.height = "460px";
          image.style.objectFit = "cover";
          image.style.background = "#f1e4d0";
          const proxyUrl = instagramProxyUrl(imageUrl);
          image.onerror = () => {
            if (!instagramCoverData.has(href) && image.src !== proxyUrl) image.src = proxyUrl;
            else image.style.display = "none";
          };
          card.appendChild(image);
        }

        const caption = clonedDocument.createElement("span");
        caption.textContent = "Ver el post completo en Instagram";
        caption.style.display = "block";
        caption.style.padding = "14px 16px";
        caption.style.fontSize = "14px";
        caption.style.fontWeight = "600";
        card.appendChild(caption);
        element.replaceWith(card);

        const rect = card.getBoundingClientRect();
        if (rect.height > 0) breakRegions.push({ top: rect.top, bottom: rect.bottom });
        instagramLinks.push({ href, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      });
    },
  });

  if (!canvas.width || !canvas.height) throw new Error("No se pudo capturar la pagina");

  const pageCuts = [0];
  while (pageCuts[pageCuts.length - 1] < height) {
    const current = pageCuts[pageCuts.length - 1];
    let next = Math.min(height, current + pageCssHeight);
    if (next < height) {
      const region = breakRegions
        .filter((candidate) => candidate.top > current + 24 && candidate.top < next && candidate.bottom > next && candidate.bottom - candidate.top <= pageCssHeight)
        .sort((a, b) => b.top - a.top)[0];
      if (region && region.top - current > 80) next = region.top;
    }
    if (next <= current) next = Math.min(height, current + pageCssHeight);
    pageCuts.push(next);
  }

  for (let page = 0; page < pageCuts.length - 1; page += 1) {
    const sourceY = Math.round((pageCuts[page]! / width) * canvas.width);
    const sourceBottom = Math.min(canvas.height, Math.round((pageCuts[page + 1]! / width) * canvas.width));
    const sourceHeight = Math.max(1, sourceBottom - sourceY);
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = canvas.width;
    pageCanvas.height = sourceHeight;
    const context = pageCanvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la pagina para el PDF");
    context.fillStyle = pageBackground;
    context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    context.drawImage(canvas, 0, sourceY, canvas.width, sourceHeight, 0, 0, canvas.width, sourceHeight);
    if (page > 0) pdf.addPage();
    const [red, green, blue] = pdfRgb(pageBackground);
    pdf.setFillColor(red, green, blue);
    pdf.rect(0, 0, pageWidth, pageHeight, "F");
    pdf.addImage(pageCanvas, "JPEG", 0, 0, pageWidth, (sourceHeight * pageWidth) / canvas.width);

    instagramLinks.forEach((link) => {
      const linkTop = Math.max(link.top, pageCuts[page]!);
      const linkBottom = Math.min(link.top + link.height, pageCuts[page + 1]!);
      if (linkBottom <= linkTop) return;
      pdf.link(
        Math.max(0, (link.left * pageWidth) / width),
        ((linkTop - pageCuts[page]!) * pageWidth) / width,
        Math.min(pageWidth, (link.width * pageWidth) / width),
        ((linkBottom - linkTop) * pageWidth) / width,
        { url: link.href },
      );
    });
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
