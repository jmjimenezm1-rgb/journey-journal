import { createFileRoute } from "@tanstack/react-router";
import { TripOverview } from "@/components/overview/TripOverview";

export const Route = createFileRoute("/_authenticated/trip-overview/$id")({
  head: () => ({
    meta: [
      { title: "Lo principal del viaje · Atlas" },
      { name: "description", content: "Resumen visual con mapa, datos y ciudades principales del viaje." },
      { property: "og:title", content: "Lo principal del viaje · Atlas" },
      { property: "og:description", content: "Resumen visual con mapa, datos y ciudades principales del viaje." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  ssr: false,
  component: () => <TripOverview tripId={Route.useParams().id} />,
});
