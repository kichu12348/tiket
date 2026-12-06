import "@/happydom";
import { describe, test, expect } from "bun:test";
import React from "react";

// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rFrontend = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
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
  // Ignore if unified
}

import { fireEvent, render, screen } from "@testing-library/react";
import { useForm, type FieldValues } from "react-hook-form";
import DateTimeField from "../index";
import type { FormField } from "@/types/form";

const field: FormField = {
  id: "when_field",
  eventId: "evt-1",
  name: "when",
  label: "When",
  fieldType: "datetime",
  isRequired: false,
  options: null,
  sortOrder: 0,
  page: 1,
  createdAt: "2026-01-01T00:00:00Z",
};

function Wrapper({ target }: { target: FormField }) {
  const { control } = useForm<FieldValues>({ defaultValues: {} });
  return <DateTimeField field={target} control={control} timezone="UTC" />;
}

describe("DateTimeField modes", () => {
  test("shows both pickers by default", () => {
    render(<Wrapper target={field} />);
    expect(screen.getByText("Pick a date")).toBeInTheDocument();
    expect(screen.getByText("Select time")).toBeInTheDocument();
  });

  test("date-only mode hides the time picker", () => {
    render(
      <Wrapper target={{ ...field, options: { dateTimeMode: "date" } }} />,
    );
    expect(screen.getByText("Pick a date")).toBeInTheDocument();
    expect(screen.queryByText("Select time")).not.toBeInTheDocument();
  });

  test("time-only mode hides the date picker", () => {
    render(
      <Wrapper target={{ ...field, options: { dateTimeMode: "time" } }} />,
    );
    expect(screen.queryByText("Pick a date")).not.toBeInTheDocument();
    expect(screen.getByText("Select time")).toBeInTheDocument();
  });

  test("time-only mode starts from a Select time button and then shows the segmented picker", () => {
    render(
      <Wrapper target={{ ...field, options: { dateTimeMode: "time" } }} />,
    );
    expect(screen.queryByRole("group", { name: "Time" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select time" }));
    expect(screen.getByRole("group", { name: "Time" })).toBeInTheDocument();
    expect(screen.queryByText("Select time")).not.toBeInTheDocument();
  });
});