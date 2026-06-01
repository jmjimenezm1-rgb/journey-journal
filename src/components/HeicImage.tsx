import { useEffect, useRef, useState } from "react";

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

export function HeicImage({
  src,
  alt,
  className,
  onConverted,
}: {
  src: string;
  alt?: string;
  className?: string;
  onConverted?: (blob: Blob) => void;
}) {
  const isHeic = isHeicSource(src);
  const onConvertedRef = useRef(onConverted);
  const [resolved, setResolved] = useState<string | null>(isHeic ? null : src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onConvertedRef.current = onConverted;
  }, [onConverted]);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    if (isHeic) {
      setResolved(null);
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
      conversion
        .then(({ blob, url }) => {
          if (!cancelled) {
            setResolved(url);
            onConvertedRef.current?.(blob);
          }
        })
        .catch((error) => {
          heicPreviewCache.delete(src);
          console.error("No se pudo convertir la fotografía HEIC", error);
          if (!cancelled) setFailed(true);
        });
    } else {
      setResolved(src);
    }
    return () => {
      cancelled = true;
    };
  }, [src, isHeic]);

  if (failed) {
    return (
      <div
        className={`${className ?? ""} flex aspect-square items-center justify-center bg-muted text-xs text-muted-foreground`}
      >
        No se pudo cargar
      </div>
    );
  }

  if (!resolved) {
    return (
      <div
        className={`${className ?? ""} flex aspect-square items-center justify-center bg-muted text-xs text-muted-foreground`}
      >
        Convirtiendo HEIC…
      </div>
    );
  }

  return <img src={resolved} alt={alt ?? ""} className={className} loading="lazy" />;
}