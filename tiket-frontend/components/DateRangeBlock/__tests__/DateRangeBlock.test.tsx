import "@/happydom";
import { afterEach, describe, expect, mock, test } from "bun:test";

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
import DateRangeBlock from "@/components/DateRangeBlock";

const FUTURE = new Date();
FUTURE.setFullYear(FUTURE.getFullYear() + 1);
const at = (h: number, m: number) => {
  const d = new Date(FUTURE);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const hours = () => screen.getAllByLabelText("Hour");
const minutes = () => screen.getAllByLabelText("Minute");

describe("DateRangeBlock", () => {
  afterEach(() => {
    cleanup();
  });

  test("shows the start time in the end picker when the end is earlier", () => {
    render(
      <DateRangeBlock
        startDate={at(18, 0)}
        endDate={at(14, 0)}
        hideTimezone
        onStartDateChange={() => {}}
        onEndDateChange={() => {}}
      />,
    );
    expect(hours()[1].textContent).toBe("06");
    expect(minutes()[1].textContent).toBe("00");
  });

  test("moving the start past the end pushes the end to the start", () => {
    const onEndDateChange = mock((_date: string) => {});
    render(
      <DateRangeBlock
        startDate={at(10, 0)}
        endDate={at(11, 0)}
        hideTimezone
        onStartDateChange={() => {}}
        onEndDateChange={onEndDateChange}
      />,
    );
    // 10:00 AM -> 10:00 PM, which is after the 11:00 AM end
    fireEvent.keyDown(screen.getAllByLabelText("AM or PM")[0], { key: "p" });
    expect(onEndDateChange).toHaveBeenCalledTimes(1);
    const pushed = onEndDateChange.mock.calls[0][0];
    expect(new Date(pushed).getHours()).toBe(22);
  });

  test("a valid end is left untouched", () => {
    const onEndDateChange = mock((_date: string) => {});
    render(
      <DateRangeBlock
        startDate={at(10, 0)}
        endDate={at(20, 0)}
        hideTimezone
        onStartDateChange={() => {}}
        onEndDateChange={onEndDateChange}
      />,
    );
    fireEvent.keyDown(hours()[0], { key: "ArrowUp" });
    expect(onEndDateChange).not.toHaveBeenCalled();
  });
});
