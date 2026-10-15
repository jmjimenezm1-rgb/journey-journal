import { createFileRoute } from "@tanstack/react-router";
import { CountriesPage } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries/")({
  validateSearch: (search: Record<string, unknown>) => ({
    view:
      search.view === "table" || search.view === "data" || search.view === "passport"
        ? search.view
        : "map",
  }),
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: () => <CountriesPage publicMode initialView={Route.useSearch().view} />,
});
