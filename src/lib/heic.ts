const heicPreviewCache = new Map<string, Promise<{ blob: Blob; url: string }>>();

export function isHeicSource(value: string, mimeType = "") {
  const cleanValue = value.split("?")[0]?.toLowerCase() ?? "";
  return /hei(c|f)/i.test(mimeType) || cleanValue.endsWith(".heic") || cleanValue.endsWith(".heif");
}

export async function convertHeicToJpeg(blob: Blob) {
  try {
    const { heicTo } = await import("heic-to/csp");
    return await heicTo({ blob, type: "image/jpeg", quality: 0.9 });
  } catch (primaryError) {
    const heic2any = (await import("heic2any")).default;
    const converted = await heic2any({ blob, toType: "image/jpeg", quality: 0.9 });
    console.warn("Conversión HEIC con respaldo aplicada", primaryError);
    return Array.isArray(converted) ? converted[0] : converted;
  }
}

export function getHeicPreview(src: string) {
  const conversion =
    heicPreviewCache.get(src) ??
    fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error(`No se pudo descargar HEIC (${res.status})`);
        return res.blob();
      })
      .then(convertHeicToJpeg)
      .then((jpegBlob) => ({ blob: jpegBlob, url: URL.createObjectURL(jpegBlob) }));
  heicPreviewCache.set(src, conversion);
  return conversion;
}

export function clearHeicPreview(src: string) {
  heicPreviewCache.delete(src);
}
