import type { RegistrationLocationDetails } from "@/types/registration";

/** A Google Maps link for the venue, or null when there is nothing to search. */
export function buildMapUrl(
  details: RegistrationLocationDetails | null,
): string | null {
  if (!details) return null;
  const { lat, lng, placeId, address, name } = details;
  const query =
    lat !== null && lng !== null
      ? `${lat},${lng}`
      : encodeURIComponent(address ?? name ?? "");
  if (!query) return null;
  const base = `https://www.google.com/maps/search/?api=1&query=${query}`;
  return placeId ? `${base}&query_place_id=${placeId}` : base;
}
