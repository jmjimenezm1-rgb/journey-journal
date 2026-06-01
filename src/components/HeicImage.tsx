import { useEffect, useRef, useState } from "react";
import { clearHeicPreview, getHeicPreview, isHeicSource } from "@/lib/heic";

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
      getHeicPreview(src)
        .then(({ blob, url }) => {
          if (!cancelled) {
            setResolved(url);
            onConvertedRef.current?.(blob);
          }
        })
        .catch((error) => {
          clearHeicPreview(src);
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
