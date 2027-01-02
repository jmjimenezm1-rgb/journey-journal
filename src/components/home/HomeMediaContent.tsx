import { Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Contenido de la pantalla de inicio y de la guía: imagen, vídeo,
 * PDF o PowerPoint. El PDF se muestra con el visor del navegador y
 * el PowerPoint con el visor de Office, que necesita la dirección
 * pública del archivo; en ambos casos se ofrece abrirlo o
 * descargarlo, por si el visor no carga en algún móvil.
 */
export function HomeMediaContent({
  mediaType,
  url,
  alt,
}: {
  mediaType: string | null | undefined;
  url: string;
  alt: string;
}) {
  if (mediaType === "video")
    return <video src={url} controls autoPlay className="max-h-full max-w-full" />;
  if (mediaType === "pdf" || mediaType === "powerpoint") {
    const viewerUrl =
      mediaType === "pdf"
        ? url
        : `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`;
    return (
      <div className="flex h-full min-h-0 w-full flex-col">
        <iframe
          src={viewerUrl}
          title={alt}
          className="min-h-[60vh] w-full flex-1 border-0 bg-white"
        />
        <div className="flex flex-wrap items-center justify-center gap-2 bg-background px-3 py-2">
          <Button asChild type="button" variant="outline" size="sm">
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" /> Abrir en otra pestaña
            </a>
          </Button>
          <Button asChild type="button" variant="outline" size="sm">
            <a href={url} download>
              <Download className="h-4 w-4" /> Descargar
            </a>
          </Button>
        </div>
      </div>
    );
  }
  return <img src={url} alt={alt} className="max-h-full max-w-full object-contain" />;
}
