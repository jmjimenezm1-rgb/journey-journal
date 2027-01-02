import { useEffect, useRef, useState } from "react";
import {
  INSTAGRAM_EMBED_ALLOW,
  instagramEmbedUrl,
  instagramPostUrl,
} from "@/lib/instagram";

declare global {
  interface Window {
    instgrm?: { Embeds?: { process: () => void } };
  }
}

let embedScriptPromise: Promise<void> | null = null;

function loadInstagramEmbedScript() {
  if (window.instgrm?.Embeds?.process) return Promise.resolve();
  if (!embedScriptPromise) {
    embedScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://www.instagram.com/embed.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        embedScriptPromise = null;
        reject(new Error("No se pudo cargar el código de Instagram"));
      };
      document.body.appendChild(script);
    });
  }
  return embedScriptPromise;
}

/**
 * Publicación de Instagram con el código oficial de incrustación
 * (blockquote + embed.js), que es la vía que Meta documenta para
 * posts y Reels públicos. Si el script no carga o no convierte el
 * bloque en unos segundos, se muestra el marco directo con los
 * permisos de reproducción, como hasta ahora.
 */
export function InstagramEmbed({
  url,
  title,
  className = "",
}: {
  url: string | null | undefined;
  title: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);
  const postUrl = instagramPostUrl(url);
  const embedUrl = instagramEmbedUrl(url);

  useEffect(() => {
    setFallback(false);
    const container = containerRef.current;
    if (!container || !postUrl) return;
    container.innerHTML = "";
    const blockquote = document.createElement("blockquote");
    blockquote.className = "instagram-media";
    blockquote.dataset.instgrmPermalink = postUrl;
    blockquote.dataset.instgrmVersion = "14";
    blockquote.style.margin = "0 auto";
    blockquote.style.maxWidth = "540px";
    blockquote.style.width = "100%";
    const link = document.createElement("a");
    link.href = postUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "Ver esta publicación en Instagram";
    blockquote.appendChild(link);
    container.appendChild(blockquote);

    let cancelled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled && !container.querySelector("iframe")) setFallback(true);
    }, 6000);
    loadInstagramEmbedScript()
      .then(() => {
        if (!cancelled) window.instgrm?.Embeds?.process?.();
      })
      .catch(() => {
        if (!cancelled) setFallback(true);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
    };
  }, [postUrl]);

  if (fallback && embedUrl)
    return (
      <iframe
        src={embedUrl}
        title={title}
        loading="eager"
        scrolling="yes"
        allow={INSTAGRAM_EMBED_ALLOW}
        allowFullScreen
        className={`h-full min-h-0 w-full border-0 bg-white ${className}`}
      />
    );
  return (
    <div
      ref={containerRef}
      className={`flex h-full min-h-0 w-full items-start justify-center overflow-y-auto bg-white ${className}`}
    />
  );
}
