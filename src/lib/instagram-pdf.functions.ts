import { createServerFn } from "@tanstack/react-start";

/** Instagram's embed is cross-origin; its public still-photo endpoint is not browser-readable. */
export const getInstagramPdfPhoto = createServerFn({ method: "POST" })
  .inputValidator((input: { url: string }) => {
    const url = new URL(input.url);
    if (!['www.instagram.com', 'instagram.com'].includes(url.hostname) ||
        !/^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
      throw new Error("Enlace de Instagram no válido");
    }
    return { path: url.pathname.replace(/\/$/, "") };
  })
  .handler(async ({ data }) => {
    try {
      const response = await fetch(`https://www.instagram.com${data.path}/media/?size=l`, {
        signal: AbortSignal.timeout(7000),
        headers: { Accept: "image/jpeg,image/png,image/webp" },
      });
      const type = response.headers.get("content-type")?.split(";")[0];
      if (!response.ok || !type || !["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
      const bytes = await response.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 600_000) return null;
      return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
    } catch {
      // Private posts, reels and blocked requests retain the compact text-only card.
      return null;
    }
  });