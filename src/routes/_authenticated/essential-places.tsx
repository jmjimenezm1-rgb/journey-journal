import { createFileRoute } from "@tanstack/react-router";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/_authenticated/essential-places")({
  head: () => ({ meta: [{ title: "Lugares imprescindibles · Atlas" }] }),
  component: () => <EssentialPlacesPage publicMode={false} />,
});
