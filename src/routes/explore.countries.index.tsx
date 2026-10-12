import { createFileRoute } from "@tanstack/react-router";
import { CountriesPage } from "@/routes/_authenticated/countries.index";

export const Route = createFileRoute("/explore/countries/")({
  head: () => ({ meta: [{ title: "Países públicos · Travesías" }] }),
  ssr: false,
  component: () => <CountriesPage publicMode />,
});
