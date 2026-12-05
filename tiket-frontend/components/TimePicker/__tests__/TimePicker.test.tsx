import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import React from "react";

// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  const rFrontend = require("react");

  const rTesting = require(
    require.resolve("react", {
      paths: [require.resolve("@testing-library/react")],
    }),
  );
  const i1 =
    rFrontend.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const i2 =
    rTesting.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (i1 && i2 && i1 !== i2) {
    Object.defineProperty(i1, "H", {
      get() {
        return i2.H;
      },
      set(v) {
        i2.H = v;
      },
    });
    Object.defineProperty(i1, "A", {
      get() {
        return i2.A;
      },
      set(v) {
        i2.A = v;
      },
    });
  }
} catch {
  // Ignore
}

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TimePicker from "@/components/TimePicker";
import {
  formatTime12,
  typeHourDigit,
  typeMinuteDigit,
  toTimeParts,
} from "@/components/TimePicker/functions/timeSegments";

function Harness({ initial }: { initial: Date }) {
  const [date, setDate] = React.useState(initial.toISOString());
  return <TimePicker date={date} onChange={setDate} />;
}

const segment = (name: string) => screen.getByLabelText(name);
const press = (name: string, key: string) =>
  fireEvent.keyDown(segment(name), { key });
const text = () =>
  `${segment("Hour").textContent}:${segment("Minute").textContent} ${segment("AM or PM").textContent}`;

const renderAt = (h: number, m: number) =>
  render(<Harness initial={new Date(2026, 0, 5, h, m)} />);

describe("timeSegments", () => {
  test("formats midnight and noon in 12-hour time", () => {
    expect(formatTime12(0, 0)).toBe("12:00 AM");
    expect(formatTime12(12, 30)).toBe("12:30 PM");
    expect(formatTime12(18, 0)).toBe("06:00 PM");
  });

  test("hour digits 2-9 complete the hour, 0 and 1 wait", () => {
    const parts = toTimeParts(new Date(2026, 0, 5, 9, 0));
    expect(typeHourDigit(parts, "", "5")).toMatchObject({
      advance: true,
      parts: { hour12: 5 },
    });
    expect(typeHourDigit(parts, "", "1")).toMatchObject({
      advance: false,
      buffer: "1",
    });
    expect(typeHourDigit(parts, "1", "2")).toMatchObject({
      advance: true,
      parts: { hour12: 12 },
    });
  });

  test("an hour above 12 carries the digit into the minutes", () => {
    const parts = toTimeParts(new Date(2026, 0, 5, 9, 0));
    expect(typeHourDigit(parts, "1", "3")).toMatchObject({
      advance: true,
      carry: "3",
    });
  });

  test("minute digits above 5 complete the minute", () => {
    const parts = toTimeParts(new Date(2026, 0, 5, 9, 0));
    expect(typeMinuteDigit(parts, "", "7")).toMatchObject({
      advance: true,
      parts: { minute: 7 },
    });
    expect(typeMinuteDigit(parts, "", "4")).toMatchObject({
      advance: false,
      buffer: "4",
    });
    expect(typeMinuteDigit(parts, "4", "9")).toMatchObject({
      advance: true,
      parts: { minute: 49 },
    });
  });
});

describe("TimePicker segments", () => {
  afterEach(() => {
    cleanup();
  });

  test("shows the time in 12-hour format", () => {
    renderAt(18, 0);
    expect(text()).toBe("06:00 PM");
  });

  test("A and P set AM and PM", () => {
    renderAt(18, 0);
    press("AM or PM", "a");
    expect(text()).toBe("06:00 AM");
    press("AM or PM", "P");
    expect(text()).toBe("06:00 PM");
  });

  test("typing 1 then 2 sets the hour to 12", () => {
    renderAt(18, 0);
    press("Hour", "1");
    expect(text()).toBe("01:00 PM");
    press("Hour", "2");
    expect(text()).toBe("12:00 PM");
  });

  test("typing 1 then 3 never produces hour 13", () => {
    renderAt(18, 0);
    press("Hour", "1");
    press("Hour", "3");
    expect(text()).toBe("01:03 PM");
  });

  test("minutes cannot exceed 59", () => {
    renderAt(18, 0);
    press("Minute", "7");
    expect(text()).toBe("06:07 PM");
    press("Minute", "9");
    press("Minute", "9");
    expect(Number(segment("Minute").textContent)).toBeLessThanOrEqual(59);
  });

  test("arrow keys wrap the hour and minute", () => {
    renderAt(12, 0);
    press("Hour", "ArrowUp");
    expect(segment("Hour").textContent).toBe("01");
    press("Hour", "ArrowDown");
    press("Hour", "ArrowDown");
    expect(segment("Hour").textContent).toBe("11");
    press("Minute", "ArrowDown");
    expect(segment("Minute").textContent).toBe("59");
  });
});
