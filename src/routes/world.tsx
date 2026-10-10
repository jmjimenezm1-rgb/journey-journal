import { createFileRoute } from "@tanstack/react-router";
import { WorldScreen } from "@/components/world/WorldScreen";

export const Route = createFileRoute("/world")({
  head: () => ({ meta: [{ title: "Mi mundo · Atlas" }] }),
  ssr: false,
  component: WorldScreen,
});
