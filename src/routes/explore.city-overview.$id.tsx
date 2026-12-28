import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { CityOverview } from "@/components/overview/CityOverview";

export const Route = createFileRoute("/explore/city-overview/$id")({
  head: () => ({
    meta: [
      { title: "Lo principal de la ciudad · Atlas" },
      { name: "description", content: "Rutas en el mapa, lugares, restaurantes y hoteles imprescindibles de la ciudad." },
      { property: "og:title", content: "Lo principal de la ciudad · Atlas" },
      { property: "og:description", content: "Rutas en el mapa, lugares, restaurantes y hoteles imprescindibles de la ciudad." },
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
        <CityOverview cityId={Route.useParams().id} publicMode />
      </main>
    </div>
  ),
});
