const heicPreviewCache = new Map<string, Promise<{ blob: Blob; url: string }>>();

export function isHeicSource(value: string, mimeType = "") {
  const cleanValue = value.split("?")[0]?.toLowerCase() ?? "";
  return /hei(c|f)/i.test(mimeType) || cleanValue.endsWith(".heic") || cleanValue.endsWith(".heif");
}

export async function convertHeicToJpeg(blob: Blob) {
  const heic2any = (await import("heic2any")).default;
  const converted = await heic2any({ blob, toType: "image/jpeg", quality: 0.9 });
  return Array.isArray(converted) ? converted[0] : converted;
}

export function getHeicPreview(src: string, cacheKey = src) {
  const conversion =
    heicPreviewCache.get(cacheKey) ??
    fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error(`No se pudo descargar HEIC (${res.status})`);
        return res.blob();
      })
      .then(convertHeicToJpeg)
      .then((jpegBlob) => ({ blob: jpegBlob, url: URL.createObjectURL(jpegBlob) }));
  heicPreviewCache.set(cacheKey, conversion);
  return conversion;
}

export function clearHeicPreview(src: string) {
  heicPreviewCache.delete(src);
}
