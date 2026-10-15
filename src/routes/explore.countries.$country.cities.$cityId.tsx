import { createFileRoute } from "@tanstack/react-router";
import { CountryCityDetail } from "@/routes/_authenticated/countries.$country.cities.$cityId";

export const Route = createFileRoute("/explore/countries/$country/cities/$cityId")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: search.tab === "media" || search.tab === "routes" ? search.tab : "sites",
    view: search.view === "map" ? "map" : "table",
  }),
  head: ({ params }) => ({
    meta: [{ title: `${params.cityId} · ${params.country} · Países públicos · Travesías` }],
  }),
  ssr: false,
  component: () => {
    const params = Route.useParams();
    const search = Route.useSearch();
    return (
      <CountryCityDetail
        {...params}
        tab={search.tab as "sites" | "media" | "routes"}
        view={search.view as "table" | "map"}
        publicMode
      />
    );
  },
});
