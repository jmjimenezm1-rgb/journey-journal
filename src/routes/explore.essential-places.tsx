import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { EssentialPlacesPage } from "@/components/essential-places/EssentialPlacesPage";

export const Route = createFileRoute("/explore/essential-places")({
  head: () => ({ meta: [{ title: "Lugares imprescindibles · Atlas" }] }),
  ssr: false,
  component: () => (
    <>
      <SiteHeader />
      <EssentialPlacesPage publicMode />
    </>
  ),
});
