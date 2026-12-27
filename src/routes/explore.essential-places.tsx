import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/explore/essential-places")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    placeId?: string;
    cityId?: string;
    category?: string;
    essential?: boolean;
  } => ({
    placeId: typeof search.placeId === "string" ? search.placeId : undefined,
    cityId: typeof search.cityId === "string" ? search.cityId : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    essential:
      search.essential === false || search.essential === 0 || search.essential === "0"
        ? false
        : search.essential === true || search.essential === 1 || search.essential === "1"
          ? true
          : undefined,
  }),
  head: () => ({ meta: [{ title: "Lugares imprescindibles · Atlas" }] }),
  ssr: false,
  component: () => {
    const { placeId, cityId, category, essential } = Route.useSearch();
    return (
      <>
        {!placeId && <SiteHeader />}
        <EssentialPlacesPage
          publicMode
          initialPlaceId={placeId}
          initialCityId={cityId}
          initialCategory={category}
          initialEssentialOnly={essential}
        />
      </>
    );
  },
});
