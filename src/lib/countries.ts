export const TRANSPORT_EMOJI: Record<string, string> = {
  flight: "✈️",
  own_car: "🚗",
  rental_car: "🚗",
  taxi: "🚗",
  shared: "🚗",
  bus: "🚌",
  train: "🚆",
  metro: "🚆",
  ferry: "🛳️",
  other: "🚶",
  walk: "🚶",
};

export function transportEmoji(kind?: string | null, fallbackMain?: string | null): string {
  if (kind && TRANSPORT_EMOJI[kind]) return TRANSPORT_EMOJI[kind];
  if (fallbackMain === "own") return "🚗";
  if (fallbackMain === "public") return "🚆";
  return "🚶";
}

export function midpoint(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
}

export const DASHED_POLYLINE = {
  strokeOpacity: 0,
  icons: [
    {
      icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 3 },
      offset: "0",
      repeat: "14px",
    },
  ],
};
