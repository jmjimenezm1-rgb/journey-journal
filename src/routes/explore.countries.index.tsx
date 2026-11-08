import { createFileRoute } from "@tanstack/react-router";
import { CountriesPage, type CountriesOverviewView } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries/")({
  validateSearch: (search: Record<string, unknown>): { view: CountriesOverviewView; profileId?: string } => ({
    view:
      search.view === "table" || search.view === "data" || search.view === "passport" || search.view === "journey"
        ? search.view
        : "map",
    profileId: typeof search.profileId === "string" ? search.profileId : undefined,
  }),
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: () => <CountriesPage publicMode initialView={Route.useSearch().view} publicProfileId={Route.useSearch().profileId} />,
});
