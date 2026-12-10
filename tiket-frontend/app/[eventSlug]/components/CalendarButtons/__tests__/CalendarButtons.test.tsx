import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import CalendarButtons from "../index";

const event = {
  title: "Launch Party",
  startDate: "2030-05-01T10:00:00.000Z",
  endDate: "2030-05-01T12:00:00.000Z",
  description: "<p>Come celebrate</p>",
  locationType: "online",
  slug: "launch-party",
};

describe("CalendarButtons", () => {
  const originalOpen = window.open;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let openMock: ReturnType<typeof mock>;
  let createObjectURLMock: ReturnType<typeof mock>;

  beforeEach(() => {
    openMock = mock(() => null);
    createObjectURLMock = mock(() => "blob:mock");
    window.open = openMock as unknown as typeof window.open;
    URL.createObjectURL = createObjectURLMock as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = mock(() => {}) as unknown as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    window.open = originalOpen;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("renders buttons, not links, and builds nothing until clicked", () => {
    render(<CalendarButtons event={event} />);

    const google = screen.getByTestId("add-to-google-calendar-btn");
    const ics = screen.getByTestId("download-ics-btn");
    expect(google.tagName).toBe("BUTTON");
    expect(ics.tagName).toBe("BUTTON");
    expect(google.getAttribute("href")).toBeNull();
    expect(ics.getAttribute("href")).toBeNull();
    expect(openMock).not.toHaveBeenCalled();
    expect(createObjectURLMock).not.toHaveBeenCalled();
  });

  it("opens the Google Calendar URL when clicked", () => {
    render(<CalendarButtons event={event} />);

    fireEvent.click(screen.getByTestId("add-to-google-calendar-btn"));

    expect(openMock).toHaveBeenCalledTimes(1);
    const [url, target, features] = openMock.mock.calls[0] as string[];
    expect(url).toContain("https://calendar.google.com/calendar/render");
    expect(url).toContain("Launch+Party");
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");
  });

  it("builds and downloads the .ics file when clicked", () => {
    render(<CalendarButtons event={event} />);

    fireEvent.click(screen.getByTestId("download-ics-btn"));

    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    const blob = createObjectURLMock.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe("text/calendar;charset=utf-8");
  });
});
