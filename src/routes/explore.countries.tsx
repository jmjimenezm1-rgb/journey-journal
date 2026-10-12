import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { CountriesPage } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries")({
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: PublicCountriesPage,
});

function PublicCountriesPage() {
  return (
    <div className="min-h-screen bg-background" data-public-countries="true">
      <SiteHeader brand="Travesías" showComments />
      <main className="min-h-screen pt-20" aria-label="Países públicos">
        <CountriesPage publicMode />
      </main>
    </div>
  );
}
