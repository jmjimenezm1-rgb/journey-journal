import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { TripOverview } from "@/components/overview/TripOverview";

export const Route = createFileRoute("/explore/trip-overview/$id")({
  head: () => ({
    meta: [
      { title: "Lo principal del viaje · Atlas" },
      { name: "description", content: "Mapa del itinerario, datos clave y ciudades del viaje." },
      { property: "og:title", content: "Lo principal del viaje · Atlas" },
      { property: "og:description", content: "Mapa del itinerario, datos clave y ciudades del viaje." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  ssr: false,
  component: () => (
    <div className="min-h-screen bg-background">
      <SiteHeader
        brandClassName="text-foreground"
        backClassName="border-foreground/40 text-foreground hover:bg-foreground/10"
      />
      <main className="container mx-auto px-6 pb-16 pt-28">
        <TripOverview tripId={Route.useParams().id} publicMode />
      </main>
    </div>
  ),
});
