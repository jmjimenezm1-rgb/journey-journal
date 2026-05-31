import { createServerFn } from "@tanstack/react-start";

export const getMapsKey = createServerFn({ method: "GET" }).handler(async () => {
  return { key: process.env.GOOGLE_MAPS_BROWSER_KEY ?? "" };
});