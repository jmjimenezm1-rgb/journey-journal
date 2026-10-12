import { createFileRoute } from "@tanstack/react-router";
import { CountryDetail } from "@/routes/_authenticated/countries.$country.index";

export const Route = createFileRoute("/explore/countries/$country")({
  validateSearch: (search: Record<string, unknown>) => ({
    countryTab:
      search.countryTab === "cities"
        ? "cities"
        : search.countryTab === "places"
          ? "places"
          : "trips",
  }),
  head: ({ params }) => ({
    meta: [{ title: `${params.country} · Países públicos · Travesías` }],
  }),
  ssr: false,
  component: () => <CountryDetail publicMode />,
});
