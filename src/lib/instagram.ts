/**
 * URL canónica de un post o reel de Instagram, sin parámetros de
 * seguimiento. Devuelve null si la dirección no es de un post o reel.
 */
export function instagramPostUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.trim().match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match) return null;
  const kind = match[1].toLowerCase() === "reels" ? "reel" : match[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${match[2]}/`;
}

/**
 * Dirección del marco incrustado de un post o reel. Si la URL guardada
 * no tiene la forma esperada, se limpia de parámetros y se le añade
 * «/embed», como se hacía antes.
 */
export function instagramEmbedUrl(url: string | null | undefined): string | null {
  const postUrl = instagramPostUrl(url);
  if (postUrl) return `${postUrl}embed`;
  if (!url?.trim()) return null;
  return `${url.trim().split(/[?#]/)[0].replace(/\/$/, "")}/embed`;
}
