import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/explore/countries")({
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: PublicCountriesLayout,
});

function PublicCountriesLayout() {
  return (
    <div className="min-h-screen bg-background" data-public-countries="true">
      <SiteHeader
        brand="Travesías"
        showComments
        brandClassName="text-primary"
        backClassName="border-primary/40 text-primary hover:bg-primary/10"
      />
      <main className="min-h-screen pt-20" aria-label="Países públicos">
        <Outlet />
      </main>
    </div>
  );
}
