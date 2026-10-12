/**
 * Instagram no expone de forma fiable la imagen de portada a una aplicación
 * cliente. El exportador de PDF admite que esta función no encuentre una
 * imagen y conserva en ese caso el texto y el enlace al post.
 */
export async function getInstagramPdfPhoto(_input: {
  data: { url: string };
}): Promise<string | null> {
  return null;
}
