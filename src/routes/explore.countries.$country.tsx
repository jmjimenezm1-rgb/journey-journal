import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/explore/countries/$country")({
  head: ({ params }) => ({
    meta: [{ title: `${params.country} · Países públicos · Travesías` }],
  }),
  ssr: false,
  component: () => <Outlet />,
});
