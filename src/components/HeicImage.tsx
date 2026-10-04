import { useEffect, useRef, useState } from "react";
import { clearHeicPreview, getHeicPreview, isHeicSource } from "@/lib/heic";
import { getPhotoUrl } from "@/lib/photo-url";

export function HeicImage({
  src,
  storagePath,
  alt,
  className,
  onConverted,
  onLoad,
  loading = "lazy",
}: {
  src?: string;
  storagePath?: string;
  alt?: string;
  className?: string;
  onConverted?: (blob: Blob) => void;
  onLoad?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  loading?: "lazy" | "eager";
}) {
  const [signedSrc, setSignedSrc] = useState<string | null>(src ?? null);
  const isHeic = isHeicSource(storagePath ?? signedSrc ?? src ?? "");
  const onConvertedRef = useRef(onConverted);
  const visibilityRef = useRef<HTMLDivElement>(null);
  const [resolved, setResolved] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(!isHeic);

  useEffect(() => {
    onConvertedRef.current = onConverted;
  }, [onConverted]);

  // Evita convertir originales HEIC que todavía están fuera de pantalla.
  useEffect(() => {
    if (!isHeic) {
      setIsNearViewport(true);
      return;
    }

    setIsNearViewport(false);
    const element = visibilityRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isHeic, storagePath, src]);

  // Resolve signed URL from storagePath if provided
  useEffect(() => {
    let cancelled = false;
    if (storagePath) {
      setSignedSrc(null);
      getPhotoUrl(storagePath)
        .then((url) => {
          if (!cancelled) setSignedSrc(url);
        })
        .catch((err) => {
          console.error("No se pudo firmar URL", err);
          if (!cancelled) setFailed(true);
        });
    } else if (src) {
      setSignedSrc(src);
    }
    return () => {
      cancelled = true;
    };
  }, [storagePath, src]);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    if (!signedSrc) {
      setResolved(null);
      return;
    }
    if (isHeic && !isNearViewport) {
      setResolved(null);
      return;
    }
    if (isHeic) {
      setResolved(null);
      getHeicPreview(signedSrc, storagePath ?? signedSrc)
        .then(({ blob, url }) => {
          if (!cancelled) {
            setResolved(url);
            onConvertedRef.current?.(blob);
          }
        })
        .catch((error) => {
          clearHeicPreview(storagePath ?? signedSrc);
          console.error("No se pudo convertir la fotografía HEIC", error);
          if (!cancelled) setFailed(true);
        });
    } else {
      setResolved(signedSrc);
    }
    return () => {
      cancelled = true;
    };
  }, [signedSrc, isHeic, isNearViewport]);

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
        ref={visibilityRef}
        className={`${className ?? ""} flex aspect-square items-center justify-center bg-muted text-xs text-muted-foreground`}
      >
        {isHeic && !isNearViewport ? "Esperando para cargar." : "Convirtiendo HEIC…"}
      </div>
    );
  }

  return <img src={resolved} alt={alt ?? ""} className={className} loading={loading} onLoad={onLoad} />;
}
