import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/explore/essential-places")({
  validateSearch: (search: Record<string, unknown>) => ({
    placeId: typeof search.placeId === "string" ? search.placeId : undefined,
  }),
  head: () => ({ meta: [{ title: "Lugares imprescindibles · Atlas" }] }),
  ssr: false,
  component: () => {
    const { placeId } = Route.useSearch();
    return (
      <>
        {!placeId && <SiteHeader />}
        <EssentialPlacesPage publicMode initialPlaceId={placeId} />
      </>
    );
  },
});
