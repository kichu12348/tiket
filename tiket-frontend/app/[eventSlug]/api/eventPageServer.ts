import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { TOKEN_KEY } from "@/constants/config";
import {
  getEventBySlug,
  getMe,
  getEventAvailability,
} from "./eventApi";
import type { Event } from "@/types/event";
import type { Availability } from "@/types/commerce";
import type { AuthenticatedUser } from "./eventApi";

export interface EventPageData {
  event: Event;
  user: AuthenticatedUser | null;
  availability: Availability | null;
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
    };
  });
