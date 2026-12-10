import { CalendarPlus, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Event } from "@/types/event";
import type { RegistrationLocation } from "@/types/registration";
import buttons from "../../../../InfoButtons.module.css";
import { buildCalendarLinks } from "./functions/buildCalendarLinks";

interface CalendarMenuProps {
  event: Event;
  location: RegistrationLocation;
}

export default function CalendarMenu({ event, location }: CalendarMenuProps) {
  const { googleUrl, icsHref, icsFileName } = buildCalendarLinks(
    event,
    location,
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={buttons.secondary}
          data-testid="add-to-calendar-btn"
        >
          <CalendarPlus size={14} aria-hidden="true" />
          Add to calendar
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-testid="calendar-menu">
        <DropdownMenuItem asChild>
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="add-to-google-calendar-btn"
          >
            Google Calendar
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            suppressHydrationWarning
            href={icsHref}
            download={icsFileName}
            data-testid="download-ics-btn"
          >
            Download .ics
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
