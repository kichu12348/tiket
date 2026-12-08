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

import { render, screen, fireEvent } from "@testing-library/react";
import { useForm, type FieldValues } from "react-hook-form";
import CheckboxField from "../index";
import type { FormField } from "@/types/form";

const field: FormField = {
  id: "terms_field",
  eventId: "evt-1",
  name: "terms",
  label: "I agree to the event rules",
  fieldType: "checkbox",
  isRequired: true,
  options: null,
  sortOrder: 0,
  page: 1,
  createdAt: "2026-01-01T00:00:00Z",
};

function Wrapper({
  target,
  error,
}: {
  target: FormField;
  error?: { message?: string };
}) {
  const { control, watch } = useForm<FieldValues>({ defaultValues: {} });
  return (
    <>
      <CheckboxField field={target} control={control} error={error} />
      <output data-testid="value">{String(watch(target.id) ?? "")}</output>
    </>
  );
}

describe("CheckboxField", () => {
  test("renders one checkbox labelled by the question", () => {
    render(<Wrapper target={field} />);

    expect(
      screen.getByRole("checkbox", { name: /I agree to the event rules/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByText("*")).toBeInTheDocument();
  });

  test("ticking stores Yes and unticking clears the answer", () => {
    render(<Wrapper target={field} />);
    const checkbox = screen.getByRole("checkbox");

    expect(screen.getByTestId("value")).toHaveTextContent("");

    fireEvent.click(checkbox);
    expect(screen.getByTestId("value")).toHaveTextContent("Yes");

    fireEvent.click(checkbox);
    expect(screen.getByTestId("value")).toHaveTextContent("");
  });

  test("marks only the checkbox invalid when there is an error", () => {
    const { rerender } = render(<Wrapper target={field} />);
    expect(screen.getByRole("checkbox")).not.toHaveAttribute("aria-invalid", "true");
    rerender(<Wrapper target={field} error={{ message: "Required" }} />);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
  });
  test("does not show a required marker for optional checkboxes", () => {
    render(<Wrapper target={{ ...field, isRequired: false }} />);
    expect(screen.queryByText("*")).not.toBeInTheDocument();
  });
});
