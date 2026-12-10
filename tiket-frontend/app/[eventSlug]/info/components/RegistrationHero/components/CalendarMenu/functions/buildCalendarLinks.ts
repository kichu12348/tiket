import { buildGoogleCalendarUrl, buildIcsContent } from "@/lib/calendar";
import type { Event } from "@/types/event";
import type { RegistrationLocation } from "@/types/registration";

export interface CalendarLinks {
  googleUrl: string;
  icsHref: string;
  icsFileName: string;
}

export function buildCalendarLinks(
  event: Event,
  location: RegistrationLocation,
): CalendarLinks {
  const calendarEvent = {
    title: event.title,
    startDate: event.startDate,
    endDate: event.endDate,
    description: event.description,
    locationDetails: location.details,
    locationType: location.type,
    slug: event.slug,
  };
  return {
    googleUrl: buildGoogleCalendarUrl(calendarEvent),
    icsHref: `data:text/calendar;charset=utf-8,${encodeURIComponent(buildIcsContent(calendarEvent))}`,
    icsFileName: `${event.slug || "event"}.ics`,
  };
}
