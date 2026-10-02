import { createFileRoute } from "@tanstack/react-router";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/_authenticated/essential-places")({
  head: () => ({ meta: [{ title: "Lugares imprescindibles · Atlas" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    placeId: typeof search.placeId === "string" ? search.placeId : undefined,
    cityId: typeof search.cityId === "string" ? search.cityId : undefined,
  }),
  component: EssentialPlacesRoute,
});

function EssentialPlacesRoute() {
  const { placeId, cityId } = Route.useSearch();
  return <EssentialPlacesPage publicMode={false} initialPlaceId={placeId} initialCityId={cityId} />;
}
