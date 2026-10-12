import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { CountriesPage } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries")({
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: () => (
    <>
      <SiteHeader />
      <main className="pt-20">
        <CountriesPage publicMode />
      </main>
    </>
  ),
});
