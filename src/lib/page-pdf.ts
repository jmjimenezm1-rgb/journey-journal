import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { getInstagramPdfPhoto } from "@/lib/instagram-pdf.functions";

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

function pdfRgb(value: string): [number, number, number] {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)];
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return [255, 250, 240];
}

function documentRect(element: Element, document: Document) {
  const rect = element.getBoundingClientRect();
  const scrollTop = document.documentElement.scrollTop || document.body.scrollTop || 0;
  return { top: rect.top + scrollTop, bottom: rect.bottom + scrollTop, left: rect.left, width: rect.width, height: rect.height };
}

type PdfMapPoint = { name: string; lat: number; lng: number };

/** Imagen estática del mapa para el PDF: el mapa interactivo de Google no se
 *  captura (teselas sin CORS y controles), así que se compone con teselas de
 *  OpenStreetMap (CORS abierto), la línea de puntos y marcadores numerados. */
async function buildStaticMapImage(points: PdfMapPoint[], width: number, height: number): Promise<string | null> {
  if (!points.length || width < 50 || height < 50) return null;
  const project = (lat: number, lng: number, zoom: number) => {
    const scale = 256 * 2 ** zoom;
    const x = ((lng + 180) / 360) * scale;
    const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
    return { x, y };
  };
  let zoom = 3;
  for (let candidate = 16; candidate >= 2; candidate -= 1) {
    const projected = points.map((p) => project(p.lat, p.lng, candidate));
    const spanX = Math.max(...projected.map((p) => p.x)) - Math.min(...projected.map((p) => p.x));
    const spanY = Math.max(...projected.map((p) => p.y)) - Math.min(...projected.map((p) => p.y));
    if (spanX <= width - 96 && spanY <= height - 96) { zoom = candidate; break; }
    zoom = candidate;
  }
  if (points.length === 1) zoom = 11;
  const projected = points.map((p) => project(p.lat, p.lng, zoom));
  const centerX = (Math.max(...projected.map((p) => p.x)) + Math.min(...projected.map((p) => p.x))) / 2;
  const centerY = (Math.max(...projected.map((p) => p.y)) + Math.min(...projected.map((p) => p.y))) / 2;
  const originX = centerX - width / 2;
  const originY = centerY - height / 2;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#f1e4d0";
  context.fillRect(0, 0, width, height);

  const tileCount = 2 ** zoom;
  const firstTileX = Math.floor(originX / 256);
  const lastTileX = Math.floor((originX + width) / 256);
  const firstTileY = Math.floor(originY / 256);
  const lastTileY = Math.floor((originY + height) / 256);
  const tiles: Array<Promise<void>> = [];
  for (let tileX = firstTileX; tileX <= lastTileX; tileX += 1) {
    for (let tileY = firstTileY; tileY <= lastTileY; tileY += 1) {
      if (tileY < 0 || tileY >= tileCount) continue;
      const wrappedX = ((tileX % tileCount) + tileCount) % tileCount;
      tiles.push((async () => {
        try {
          const response = await fetch(`https://tile.openstreetmap.org/${zoom}/${wrappedX}/${tileY}.png`);
          if (!response.ok) return;
          const bitmap = await createImageBitmap(await response.blob());
          context.drawImage(bitmap, tileX * 256 - originX, tileY * 256 - originY);
        } catch { /* Sin tesela: queda el fondo y los marcadores. */ }
      })());
    }
  }
  await Promise.all(tiles);

  const positions = projected.map((p) => ({ x: p.x - originX, y: p.y - originY }));
  if (positions.length > 1) {
    context.beginPath();
    context.setLineDash([2, 8]);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.strokeStyle = "#a84d2c";
    positions.forEach((p, i) => (i === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)));
    context.stroke();
    context.setLineDash([]);
  }
  positions.forEach((p, i) => {
    context.beginPath();
    context.arc(p.x, p.y, 13, 0, Math.PI * 2);
    context.fillStyle = "#a84d2c";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#fffaf0";
    context.stroke();
    context.fillStyle = "#fffaf0";
    context.font = "bold 12px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(i + 1), p.x, p.y + 0.5);
  });
  context.font = "10px sans-serif";
  context.textAlign = "right";
  context.fillStyle = "rgba(59,36,29,0.75)";
  context.fillText("© OpenStreetMap contributors", width - 6, height - 8);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export async function shareOrDownloadPagePdf(title: string) {
  const root = document.body;
  const instagramUrls = [...new Set(Array.from(document.querySelectorAll<HTMLImageElement>("[data-pdf-instagram-photo]"))
    .map((image) => image.dataset.pdfInstagramPhoto).filter((url): url is string => Boolean(url)))];
  const instagramPhotos = new Map<string, string>();
  // Limit simultaneous requests: an unavailable Instagram image must never block the export.
  for (let start = 0; start < instagramUrls.length; start += 4) {
    const batch = instagramUrls.slice(start, start + 4);
    await Promise.all(batch.map(async (url) => {
      try {
        const photo = await getInstagramPdfPhoto({ data: { url } });
        if (photo) instagramPhotos.set(url, photo);
      } catch { /* Keep the link and caption when the photo is unavailable. */ }
    }));
  }
  // Mapas: imagen estática por cada mapa de puntos de la página.
  const mapImages = new Map<string, string>();
  for (const element of Array.from(document.querySelectorAll<HTMLElement>("[data-pdf-map-points]"))) {
    const raw = element.dataset.pdfMapPoints;
    if (!raw || mapImages.has(raw)) continue;
    try {
      const points = JSON.parse(raw) as PdfMapPoint[];
      const rect = element.getBoundingClientRect();
      const image = await buildStaticMapImage(points, Math.round(Math.min(Math.max(rect.width, 320), 960)), Math.round(Math.max(rect.height, 240)));
      if (image) mapImages.set(raw, image);
    } catch { /* El mapa queda como estaba si no se puede componer. */ }
  }
  // Portadas de ciudad: en pantalla ya están cargadas, pero en el clon de
  // html2canvas no se resuelven igual que la cabecera (las HEIC son URL blob
  // y las firmadas dependen de CORS). Se incrustan como data URL, igual que
  // las fotos de Instagram y el mapa, sin recorrer la página ni tocar el
  // resto de imágenes (la cabecera queda como estaba).
  const cityImages = new Map<string, string>();
  await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>("[data-pdf-city-card] img")).map(async (image) => {
    const src = image.getAttribute("src");
    if (!src || src.startsWith("data:") || cityImages.has(src)) return;
    try {
      const response = await fetch(src);
      if (!response.ok) return;
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      cityImages.set(src, dataUrl);
    } catch { /* Si no se puede incrustar, queda la URL original. */ }
  }));
  const viewportWidth = Math.max(document.documentElement.clientWidth, window.innerWidth);
  // Se captura con un ancho fijo mas estrecho que el escritorio: al llevarlo a A4
  // el texto resultante es notablemente mas legible.
  const width = Math.min(Math.max(viewportWidth, 360), 960);
  const height = Math.max(root.scrollHeight, document.documentElement.scrollHeight, window.innerHeight);
  if (!width || !height) throw new Error("La pagina no tiene contenido para exportar");
  const detectedBackground = getComputedStyle(document.body).backgroundColor;
  const isPlainColor = /^(#[0-9a-f]{3,8}|rgba?\()/i.test(detectedBackground || "");
  const pageBackground = detectedBackground && detectedBackground !== "rgba(0, 0, 0, 0)" && isPlainColor
    ? detectedBackground
    : "#fffaf0";

  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const contentPageHeight = pageHeight - margin * 2;
  const scaleToPdf = contentWidth / width;
  const pageCssHeight = Math.max(1, contentPageHeight / scaleToPdf);
  const captureScale = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2, 2400 / width);
  const breakRegions: Array<{ top: number; bottom: number; left: number; width: number; framed: boolean }> = [];
  // Banda de línea (con parte del interlineado) y núcleo de glifos: el corte
  // debe caer en el hueco entre núcleos, nunca dentro de uno.
  const textLines: Array<{ top: number; bottom: number; coreTop: number; coreBottom: number; group: number }> = [];
  const textGroupTops = new Map<number, number>();
  const clickableLinks: Array<{ href: string; left: number; top: number; width: number; height: number }> = [];
  // Al capturar mas estrecho que la ventana, el contenido se reordena y crece en alto:
  // se reserva margen suficiente y despues se recorta al final real del contenido.
  const captureHeight = Math.ceil(height * Math.max(1, viewportWidth / width) + 1600);
  let contentHeight = captureHeight;

  const canvas = await html2canvas(root, {
    backgroundColor: pageBackground,
    scale: captureScale,
    useCORS: true,
    allowTaint: false,
    imageTimeout: 15000,
    logging: false,
    width,
    height: captureHeight,
    windowWidth: width,
    windowHeight: captureHeight,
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

       // Native form controls are rasterized inconsistently by html2canvas (notably
       // select labels and date inputs). Print their visible value as regular text.
       clonedDocument.querySelectorAll<HTMLElement>("[data-pdf-profile] input, [data-pdf-profile] select, [data-pdf-profile] textarea").forEach((control) => {
         const value = control.tagName === "SELECT"
           ? (control as HTMLSelectElement).selectedOptions[0]?.textContent ?? ""
           : (control as HTMLInputElement | HTMLTextAreaElement).value;
         const printed = clonedDocument.createElement("span");
         printed.textContent = value || "—";
         printed.style.cssText = "display:block; min-height:24px; padding:4px 6px; border:1px solid #dfcdb6; border-radius:4px; background:#ffffff; font-size:12px; line-height:1.5; overflow-wrap:anywhere; white-space:pre-wrap;";
         control.replaceWith(printed);
       });

      // 1) Mutaciones que NO deben alterar la altura del documento clonado:
      //    si el contenido se desplaza, los cortes de pagina medidos despues no coinciden.
      // Controles sin sentido en papel: impresora, copiar a mi perfil, etc.
      clonedDocument.querySelectorAll('[aria-label="Imprimir y compartir PDF"], [data-pdf-hide]').forEach((element: Element) => {
        (element as HTMLElement).style.display = "none";
      });
      // El mapa interactivo se sustituye por su imagen estática con marcadores.
      clonedDocument.querySelectorAll<HTMLElement>("[data-pdf-map-points]").forEach((element) => {
        const image = element.dataset.pdfMapPoints ? mapImages.get(element.dataset.pdfMapPoints) : null;
        if (!image) return;
        const img = clonedDocument.createElement("img");
        img.src = image;
        img.alt = "Mapa del itinerario";
        img.style.cssText = "display:block; width:100%; height:100%; object-fit:cover;";
        element.replaceChildren(img);
        element.style.overflow = "hidden";
      });
      clonedDocument.querySelectorAll("img").forEach((element: Element) => {
        if (element instanceof HTMLImageElement) element.loading = "eager";
      });
      // Portadas de ciudad incrustadas como data URL, sin crossorigin: con ese
      // atributo el clon no carga ni las data URL ni las blob.
      clonedDocument.querySelectorAll("[data-pdf-city-card] img").forEach((element: Element) => {
        const src = element.getAttribute("src");
        const embedded = src ? cityImages.get(src) : null;
        if (embedded) {
          element.removeAttribute("crossorigin");
          element.setAttribute("loading", "eager");
          element.setAttribute("src", embedded);
        }
      });
      clonedDocument.querySelectorAll("[fill], [stroke]").forEach((element: Element) => {
        for (const attribute of ["fill", "stroke"] as const) {
          const value = element.getAttribute(attribute);
          if (value && /oklch|oklab|lab\(|lch\(|color\(/i.test(value)) element.setAttribute(attribute, "#a84d2c");
        }
      });

      // La cabecera de navegacion pertenece a la aplicacion: se oculta sin colapsar su espacio.
      clonedDocument.querySelectorAll('header, nav, [role="navigation"]').forEach((element) => {
        (element as HTMLElement).style.visibility = "hidden";
      });

      // Los embeds de Instagram no son capturables: se ocultan y se muestran las tarjetas
      // compactas (rotulo + texto + enlace) que TopInstagram renderiza solo para el PDF.
      const igStyle = clonedDocument.createElement("style");
      igStyle.textContent = `
        [data-ig-embed], iframe[src*="instagram."], .instagram-media { display: none !important; }
        [data-pdf-only] { display: block !important; }
        [data-ig-grid] { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 8px !important; }
        [data-pdf-instagram-photo]:not([src]) { display: none !important; }
         [data-pdf-instagram-photo][src] { display: block !important; width: 72px; height: 72px; object-fit: cover; border-radius: 4px; flex: none; }
        [data-pdf-city-grid] { grid-template-columns: 1fr !important; }
        [data-pdf-city-card] { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) !important; align-items: center; }
        [data-pdf-city-card] > a { min-width: 0; }
        /* El degradado sobre la foto usa color-mix, que al sustituirse por un
           color sólido tapaba la imagen: se restaura con rgba. */
        [data-pdf-city-card] .bg-gradient-to-t { background-image: linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0.45) 50%, rgba(0,0,0,0.2)) !important; }
        .line-clamp-2, .line-clamp-3, [class*="line-clamp-"] { display: block !important; overflow: visible !important; -webkit-line-clamp: unset !important; }
        .truncate { overflow: visible !important; text-overflow: clip !important; white-space: normal !important; }
        [data-pdf-profile] { overflow: visible !important; }
        [data-pdf-profile] table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; font-size: 12px !important; line-height: 1.55 !important; }
        [data-pdf-profile] th, [data-pdf-profile] td { overflow-wrap: anywhere; vertical-align: top; line-height: 1.55 !important; }
        [data-pdf-profile] th { font-size: 11px !important; }
        [data-pdf-profile] td { padding-top: 7px !important; padding-bottom: 7px !important; }
        [data-pdf-profile] li { line-height: 1.5 !important; }
        [data-pdf-profile] input, [data-pdf-profile] select { min-width: 0 !important; max-width: 100% !important; font-size: 12px !important; }
      `;
      clonedDocument.head.appendChild(igStyle);
       clonedDocument.querySelectorAll<HTMLImageElement>("[data-pdf-instagram-photo]").forEach((image) => {
         const url = image.dataset.pdfInstagramPhoto;
         const photo = url ? instagramPhotos.get(url) : null;
         if (photo) image.src = photo;
       });

      // 2) Medicion posterior a las mutaciones: cortes de pagina y enlaces.
      const addRegion = (element: Element) => {
        const rect = documentRect(element, clonedDocument);
        if (rect.height <= 0) return;
        const style = (clonedDocument.defaultView ?? window).getComputedStyle(element);
        const framed = Number.parseFloat(style.borderTopWidth) > 0
          && style.borderTopStyle !== "none" && style.borderTopStyle !== "hidden";
        breakRegions.push({ top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width, framed });
      };
      // Solo los elementos indivisibles: una sección puede contener varios cuadros
      // y no debe forzar el salto antes de todos ellos.
       clonedDocument.querySelectorAll("[data-pdf-avoid-break]:not([data-pdf-avoid-break='sites']), thead, tr, [data-pdf-profile] li").forEach(addRegion);
      // Un título se mantiene con el primer elemento de su sección, no con toda ella.
      clonedDocument.querySelectorAll("h1, h2, h3").forEach((heading) => {
        const rect = documentRect(heading, clonedDocument);
        const section = heading.closest("section");
        const next = heading.nextElementSibling ?? (section ? Array.from(section.children).find((child) => child !== heading) : null);
        const firstItem = next?.querySelector("[data-pdf-avoid-break], tbody tr, a") ?? next;
        const firstRect = firstItem ? documentRect(firstItem, clonedDocument) : null;
        if (rect.height > 0) breakRegions.push({ top: rect.top, bottom: Math.max(rect.bottom, firstRect?.bottom ?? rect.bottom), left: rect.left, width: rect.width, framed: false });
      });

       // Browser text can span a page boundary even if its enclosing section is splittable.
       // Measure actual rendered lines so every cut falls between lines, not through glyphs.
       const walker = clonedDocument.createTreeWalker(clonedDocument.body, NodeFilter.SHOW_TEXT);
       const groupIds = new Map<Element, number>();
       while (walker.nextNode()) {
         const text = walker.currentNode;
         if (!text.textContent?.trim() || !text.parentElement) continue;
         const parent = text.parentElement;
         if (parent.closest('script, style, [data-ig-embed], header, nav, [role="navigation"]')) continue;
         const style = (clonedDocument.defaultView ?? window).getComputedStyle(parent);
         if (style.display === "none" || style.visibility === "hidden") continue;
         const scrollTop = clonedDocument.documentElement.scrollTop || clonedDocument.body.scrollTop || 0;
         const range = clonedDocument.createRange();
         range.selectNodeContents(text);
         const rects = Array.from(range.getClientRects()).filter((rect) => rect.height > 0 && rect.width > 0);
         const fontSize = Number.parseFloat(style.fontSize) || 16;
         const lineHeight = Number.parseFloat(style.lineHeight) || fontSize * 1.5;
         // Grupo = bloque de texto (párrafo, título, celda…), para poder
         // evitar líneas huérfanas y viudas al paginar.
         const block = parent.closest("p, li, h1, h2, h3, h4, blockquote, td, th, figcaption") ?? parent;
         if (!groupIds.has(block)) {
           groupIds.set(block, groupIds.size);
           textGroupTops.set(groupIds.get(block)!, documentRect(block, clonedDocument).top);
         }
         const group = groupIds.get(block)!;
         const pushLine = (coreTop: number, coreBottom: number) => {
           // La banda absorbe parte del interlineado: así el corte puede
           // caer en mitad del hueco entre líneas, con margen a ambos lados
           // para acentos y descendentes, en vez de pegado a los glifos.
           const extra = Math.max(2, (lineHeight - (coreBottom - coreTop)) * 0.4);
           textLines.push({ top: coreTop - extra, bottom: coreBottom + extra, coreTop, coreBottom, group });
         };
         // Un párrafo largo puede medirse como un único rectángulo que abarca
         // todas sus líneas (p. ej. la descripción de la cabecera): ese bloque
         // no sirve para cortar entre líneas y el corte caía a mitad de una.
         // En ese caso se mide palabra a palabra y se agrupa por línea real,
         // agrupando por el centro de cada palabra (los acentos y las
         // descendentes desplazan el borde superior e inferior).
         if (rects.length === 1 && rects[0]!.height > lineHeight * 1.6 && text.textContent) {
           const lines: Array<{ top: number; bottom: number; center: number }> = [];
           for (const match of text.textContent.matchAll(/\S+/g)) {
             const wordRange = clonedDocument.createRange();
             wordRange.setStart(text, match.index);
             wordRange.setEnd(text, match.index + match[0].length);
             for (const rect of Array.from(wordRange.getClientRects())) {
               if (rect.height <= 0 || rect.width <= 0) continue;
               const top = rect.top + scrollTop;
               const bottom = rect.bottom + scrollTop;
               const center = (top + bottom) / 2;
               const line = lines.find((candidate) => Math.abs(candidate.center - center) <= lineHeight * 0.45);
               if (line) {
                 line.top = Math.min(line.top, top);
                 line.bottom = Math.max(line.bottom, bottom);
                 line.center = (line.top + line.bottom) / 2;
               } else {
                 lines.push({ top, bottom, center });
               }
             }
           }
           for (const line of lines) pushLine(line.top, line.bottom);
         } else {
           for (const rect of rects) pushLine(rect.top + scrollTop, rect.bottom + scrollTop);
         }
       }

      const cloneWindow = clonedDocument.defaultView ?? window;
      const isHidden = (element: Element) => {
        const style = cloneWindow.getComputedStyle(element);
        return style.visibility === "hidden" || style.display === "none" || element.getClientRects().length === 0;
      };
      const addLink = (href: string, element: Element) => {
        const rect = documentRect(element, clonedDocument);
        if (rect.width > 0 && rect.height > 0) clickableLinks.push({ href, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      };
      clonedDocument.querySelectorAll("a[href]").forEach((element) => {
        // Los nodos del documento clonado pertenecen a otro iframe: instanceof no es fiable.
        const href = (element as HTMLAnchorElement).href;
        if (!href || href.startsWith("javascript:") || isHidden(element)) return;
        addLink(href, element);
      });
      // Tarjetas que abren un destino por JavaScript (no son anclas en el DOM).
      clonedDocument.querySelectorAll("[data-pdf-href]").forEach((element) => {
        const href = element.getAttribute("data-pdf-href");
        if (href) addLink(new URL(href, window.location.href).href, element);
      });

      // La captura conserva el alto original, pero las tarjetas compactas pueden reducirlo.
      // Usamos el final real del contenido para no convertir ese sobrante en paginas vacias.
      const main = clonedDocument.querySelector("main");
      if (main) {
        const mainRect = documentRect(main, clonedDocument);
        contentHeight = Math.max(1, Math.min(captureHeight, Math.ceil(mainRect.bottom) + 16));
      }
    },
  });

  if (!canvas.width || !canvas.height) throw new Error("No se pudo capturar la pagina");

  // Fusiona fragmentos de una misma línea visual (negritas, enlaces…) dentro
  // de cada bloque: si no, el corte podía respetar un fragmento y partir otro.
  const mergedLines: typeof textLines = [];
  for (const line of [...textLines].sort((a, b) => a.group - b.group || a.top - b.top)) {
    const previous = mergedLines[mergedLines.length - 1];
    if (previous && previous.group === line.group && Math.abs(previous.top - line.top) <= 6) {
      previous.top = Math.min(previous.top, line.top);
      previous.bottom = Math.max(previous.bottom, line.bottom);
      previous.coreTop = Math.min(previous.coreTop, line.coreTop);
      previous.coreBottom = Math.max(previous.coreBottom, line.coreBottom);
    } else {
      mergedLines.push({ ...line });
    }
  }
  const linesByGroup = new Map<number, typeof mergedLines>();
  for (const line of mergedLines) {
    const group = linesByGroup.get(line.group) ?? [];
    group.push(line);
    linesByGroup.set(line.group, group);
  }
  for (const group of linesByGroup.values()) group.sort((a, b) => a.top - b.top);

  const pageCuts = [0];
  while (pageCuts[pageCuts.length - 1] < contentHeight) {
    const current = pageCuts[pageCuts.length - 1];
    const desired = Math.min(contentHeight, current + pageCssHeight);
    let next = desired;
    if (next < contentHeight) {
      // Corte en mitad del hueco entre la línea anterior y esta: margen de
      // seguridad a ambos lados frente a pequeños desfases entre la
      // medición en el clon y el texto rasterizado por html2canvas.
      const gapCutBefore = (line: (typeof mergedLines)[number]) => {
        const previousBottom = Math.max(
          ...mergedLines
            .filter((candidate) => candidate.top < line.top - 4 && candidate.coreBottom <= line.coreTop + 2 && candidate.coreBottom > current)
            .map((candidate) => candidate.coreBottom),
          Number.NEGATIVE_INFINITY,
        );
        return Number.isFinite(previousBottom)
          ? (previousBottom + line.coreTop) / 2
          : line.coreTop - 3;
      };
      // Seguridad final: el corte nunca cae dentro del núcleo de glifos de
      // una línea; si lo hiciera, retrocede al hueco anterior a esa línea.
      const makeSafe = (cut: number) => {
        let safe = cut;
        for (let guard = 0; guard < 10; guard += 1) {
          const split = mergedLines
            .filter((line) => line.coreTop > current + 1 && line.coreTop + 0.5 < safe && line.coreBottom - 0.5 > safe)
            .sort((a, b) => a.coreTop - b.coreTop)[0];
          if (!split) break;
          safe = gapCutBefore(split);
        }
        return safe;
      };
      const crossing = (candidate: { top: number; bottom: number }) =>
        candidate.top > current + 1 && candidate.top < next && candidate.bottom > next && candidate.bottom - candidate.top <= pageCssHeight;
      // Prefer the start of a complete card/row to a later text line inside it.
      // Among independent blocks choose the latest start, keeping the previous page full.
      const regions = breakRegions.filter(crossing).sort((a, b) => b.top - a.top);
      const region = regions.find((candidate) => !regions.some((outer) => outer !== candidate && outer.top < candidate.top && outer.bottom >= candidate.bottom));
      // No partir el recuadro, salvo que moverlo entero deje un hueco enorme:
      // si la página quedaría menos de la mitad llena y el recuadro es alto,
      // se parte por una línea de texto dentro de él y la página se aprovecha.
      const leavesHugeGap = region !== undefined
        && region.top - current < pageCssHeight * 0.5
        && region.bottom - region.top > pageCssHeight * 0.55;
      if (region && !leavesHugeGap) {
        // Unos píxeles por encima del recuadro, en el hueco previo, para que
        // su borde superior no quede rebanado por un desfase de medición.
        const previousBottom = Math.max(
          ...mergedLines
            .filter((line) => line.coreBottom <= region.top + 2 && line.coreBottom > current)
            .map((line) => line.coreBottom),
          Number.NEGATIVE_INFINITY,
        );
        next = Number.isFinite(previousBottom) && region.top - previousBottom < 8
          ? (previousBottom + region.top) / 2
          : region.top - 4;
      } else {
        const line = mergedLines.filter(crossing).sort((a, b) => b.top - a.top)[0];
        if (line) next = gapCutBefore(line);
      }
      next = makeSafe(next);
      // Huérfanas y viudas: ni una sola línea del párrafo al final de la
      // página ni una sola al principio de la siguiente, si corregirlas no
      // deja un hueco enorme.
      for (const [groupId, groupLines] of linesByGroup) {
        if (groupLines.length < 3) continue;
        const onPage = groupLines.filter((line) => line.coreTop >= current - 1 && line.coreBottom <= next + 1);
        const after = groupLines.filter((line) => line.coreTop >= next - 1);
        const beforePage = groupLines.filter((line) => line.coreBottom <= current + 1);
        if (!onPage.length || !after.length) continue;
        if (after.length === 1 && onPage.length >= 2) {
          // Viuda: la última línea pasa acompañada por la anterior.
          const candidate = makeSafe(gapCutBefore(onPage[onPage.length - 1]!));
          if (candidate - current >= pageCssHeight * 0.55) { next = candidate; break; }
        }
        if (onPage.length === 1 && after.length >= 2 && beforePage.length === 0) {
          // Huérfana: el párrafo entero empieza en la página siguiente.
          const groupTop = textGroupTops.get(groupId) ?? onPage[0]!.coreTop;
          const candidate = makeSafe(Math.min(groupTop - 4, gapCutBefore(onPage[0]!)));
          if (candidate > current && candidate - current >= pageCssHeight * 0.5) { next = candidate; break; }
        }
      }
    }
    if (next <= current) next = desired;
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
    pdf.addImage(pageCanvas, "JPEG", margin, margin, contentWidth, (sourceHeight * contentWidth) / canvas.width);

    // Recuadro partido entre páginas (p. ej. la descripción de cabecera):
    // se cierra con una línea de borde al final de esta página y se abre
    // igual al principio de la siguiente, para que no parezca rebanado.
    const segmentHeightPt = (sourceHeight * contentWidth) / canvas.width;
    pdf.setDrawColor(223, 205, 182);
    pdf.setLineWidth(0.75);
    for (const region of breakRegions) {
      if (!region.framed || region.width <= 0) continue;
      const x = margin + region.left * scaleToPdf;
      const regionWidthPt = region.width * scaleToPdf;
      if (page > 0 && region.top < pageCuts[page]! && region.bottom > pageCuts[page]!) {
        pdf.line(x, margin + 0.75, x + regionWidthPt, margin + 0.75);
      }
      if (page < pageCuts.length - 2 && region.top < pageCuts[page + 1]! && region.bottom > pageCuts[page + 1]!) {
        pdf.line(x, margin + segmentHeightPt - 0.75, x + regionWidthPt, margin + segmentHeightPt - 0.75);
      }
    }

    clickableLinks.forEach((link) => {
      const linkTop = Math.max(link.top, pageCuts[page]!);
      const linkBottom = Math.min(link.top + link.height, pageCuts[page + 1]!);
      if (linkBottom <= linkTop) return;
      const x = margin + Math.max(0, Math.min(contentWidth - 10, link.left * scaleToPdf));
      const y = margin + Math.max(0, (linkTop - pageCuts[page]!) * scaleToPdf);
      const linkWidth = Math.max(10, Math.min(pageWidth - margin - x, link.width * scaleToPdf));
      const linkHeight = Math.max(10, Math.min(pageHeight - margin - y, (linkBottom - linkTop) * scaleToPdf));
      pdf.link(
        x,
        y,
        linkWidth,
        linkHeight,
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
