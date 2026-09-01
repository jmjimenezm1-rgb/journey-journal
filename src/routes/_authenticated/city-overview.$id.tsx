import { createFileRoute } from "@tanstack/react-router";
import { CityOverview } from "@/components/overview/CityOverview";

export const Route = createFileRoute("/_authenticated/city-overview/$id")({
  head: () => ({
    meta: [
      { title: "Lo principal de la ciudad · Atlas" },
      { name: "description", content: "Resumen con rutas en el mapa, lugares, restaurantes y hoteles imprescindibles." },
      { property: "og:title", content: "Lo principal de la ciudad · Atlas" },
      { property: "og:description", content: "Resumen con rutas en el mapa, lugares, restaurantes y hoteles imprescindibles." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  ssr: false,
  component: () => <CityOverview cityId={Route.useParams().id} />,
});
