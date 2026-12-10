import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestUrl } from "@tanstack/react-start/server";
import { SITE_URL, TOKEN_KEY } from "@/constants/config";
import { getEventBySlug, getMe, getEventAvailability } from "./eventApi";
import type { Event } from "@/types/event";
import type { Availability } from "@/types/commerce";
import type { AuthenticatedUser } from "./eventApi";

export interface EventInfoData {
  event: Event;
  user: AuthenticatedUser | null;
}

/** Event and viewer for the info page. The registration itself loads client side. */
export const fetchEventInfoData = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<EventInfoData | null> => {
    const token = getCookie(TOKEN_KEY);
    const event = await getEventBySlug(slug, token);
    if (!event) return null;
    const user = token ? await getMe(token) : null;
    return { event, user };
  });

export interface EventPageData {
  event: Event;
  user: AuthenticatedUser | null;
  availability: Availability | null;
  /** This site's public origin, for the canonical and share URLs in the head. */
  origin: string;
}

/** The configured SITE_URL when valid, otherwise the origin this request came in on. */
function getSiteOrigin(): string {
  if (SITE_URL) {
    try {
      return new URL(SITE_URL).origin;
    } catch {
      // A malformed setting falls through to the request's own origin.
    }
  }
  return getRequestUrl({ xForwardedHost: true, xForwardedProto: true }).origin;
}

export const fetchEventPageData = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<EventPageData | null> => {
    const token = getCookie(TOKEN_KEY);
    const event = await getEventBySlug(slug, token);
    if (!event) return null;

    const [user, availability] = await Promise.all([
      token ? getMe(token) : Promise.resolve(null),
      getEventAvailability(event.id),
    ]);

    return {
      event,
      user,
      availability,
      origin: getSiteOrigin(),
    };
  });
