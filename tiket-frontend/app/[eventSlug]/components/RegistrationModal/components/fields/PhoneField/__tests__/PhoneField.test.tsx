import "@/happydom";
import { describe, test, expect } from "bun:test";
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
  // Ignore if unified
}

import { render, screen, fireEvent } from "@testing-library/react";
import { useForm, type FieldValues } from "react-hook-form";
import PhoneField from "../index";
import type { FormField } from "@/types/form";

const field: FormField = {
  id: "phone_field",
  eventId: "evt-1",
  name: "phone",
  label: "Phone",
  fieldType: "phone",
  isRequired: true,
  options: null,
  sortOrder: 0,
  page: 1,
  createdAt: "2026-01-01T00:00:00Z",
};

function Wrapper({ initial }: { initial: string }) {
  const { control, watch } = useForm<FieldValues>({
    defaultValues: { [field.id]: initial },
  });
  return (
    <>
      <PhoneField field={field} control={control} timezone="Asia/Kolkata" />
      <output data-testid="value">{String(watch(field.id) ?? "")}</output>
    </>
  );
}

describe("PhoneField", () => {
  test("defaults to the event timezone country when empty", () => {
    render(<Wrapper initial="" />);
    expect(screen.getByRole("button", { name: /\+91/ })).toBeInTheDocument();
  });

  test("restores the country and number from the stored value when it remounts", () => {
    const first = render(<Wrapper initial="+968 79241856" />);
    expect(screen.getByRole("button", { name: /\+968/ })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Phone number")).toHaveValue("79241856");
    first.unmount();
    render(<Wrapper initial="+968 79241856" />);
    expect(screen.getByRole("button", { name: /\+968/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /\+91/ })).toBeNull();
    expect(screen.getByTestId("value")).toHaveTextContent("+968 79241856");
  });

  test("typing stores the number with the selected dial code", () => {
    render(<Wrapper initial="" />);
    fireEvent.change(screen.getByPlaceholderText("Phone number"), {
      target: { value: "9876543210" },
    });
    expect(screen.getByTestId("value")).toHaveTextContent("+91 9876543210");
  });
});