import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/countries/$country")({
  component: CountryLayout,
});

function CountryLayout() {
  return <Outlet />;
}
