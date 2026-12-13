import { createFileRoute } from "@tanstack/react-router";
import { CountriesPage, type CountriesOverviewView } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries/")({
  validateSearch: (search: Record<string, unknown>): { view: CountriesOverviewView; profileId?: string } => ({
    view:
      search.view === "table" ||
      search.view === "data" ||
      search.view === "passport" ||
      search.view === "journey" ||
      search.view === "timeline"
        ? search.view
        : "map",
    profileId: typeof search.profileId === "string" ? search.profileId : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Países públicos · Travesías" },
      {
        name: "description",
        content: "Explora países, viajes y ciudades públicos en tablas, mapas y una línea de tiempo cronológica.",
      },
      { property: "og:title", content: "Países públicos · Travesías" },
      { property: "og:description", content: "Tablas, mapas y línea de tiempo de viajes y ciudades públicos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: () => <CountriesPage publicMode initialView={Route.useSearch().view} publicProfileId={Route.useSearch().profileId} />,
});
