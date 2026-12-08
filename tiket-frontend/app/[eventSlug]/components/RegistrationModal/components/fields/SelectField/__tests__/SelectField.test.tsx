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
import { useForm } from "react-hook-form";
import SelectField from "../index";
import type { FormField } from "@/types/form";

function Wrapper({ field, defaultValues = {} }: { field: FormField; defaultValues?: Record<string, unknown> }) {
  const { control } = useForm({ defaultValues });
  return <SelectField field={field} control={control} />;
}

function makeField(overrides: Partial<FormField> & { options?: FormField["options"] }): FormField {
  return {
    id: "pick_field",
    eventId: "evt-1",
    name: "pick",
    label: "Pick",
    fieldType: "single_select",
    isRequired: false,
    options: { choices: ["Developer", "Designer", "Manager"] },
    sortOrder: 0,
    page: 1,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

// While open the popover is modal, so the trigger is aria-hidden; it is still first in the DOM.
const trigger = () => screen.getAllByRole("combobox", { hidden: true })[0]!;
const open = () => fireEvent.click(trigger());
const option = (name: string) => screen.getByRole("option", { name });

describe("SelectField as a searchable dropdown", () => {
  test("single select shows a placeholder, filters by search and keeps one value", () => {
    render(<Wrapper field={makeField({})} />);
    expect(trigger()).toHaveTextContent("Select an option");
    open();
    expect(screen.getAllByRole("option")).toHaveLength(3);
    fireEvent.change(screen.getByPlaceholderText("Search..."), {
      target: { value: "Des" },
    });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.click(option("Designer"));
    expect(trigger()).toHaveTextContent("Designer");
    expect(screen.queryByRole("option")).toBeNull();
    open();
    fireEvent.click(option("Manager"));
    expect(trigger()).toHaveTextContent("Manager");
    expect(trigger()).not.toHaveTextContent("Designer");
  });

  test("an optional single select can be unselected, a required one cannot", () => {
    const { unmount } = render(<Wrapper field={makeField({})} />);
    open();
    fireEvent.click(option("Designer"));
    open();
    fireEvent.click(option("Designer"));
    expect(trigger()).toHaveTextContent("Select an option");
    unmount();
    render(<Wrapper field={makeField({ isRequired: true })} />);
    open();
    fireEvent.click(option("Designer"));
    open();
    fireEvent.click(option("Designer"));
    expect(trigger()).toHaveTextContent("Designer");
  });

  test("custom answers are offered only when allowCustom is set", () => {
    const { unmount } = render(<Wrapper field={makeField({})} />);
    open();
    fireEvent.change(screen.getByPlaceholderText("Search..."), {
      target: { value: "Data Scientist" },
    });
    expect(screen.queryByText(/Add .Data Scientist./)).toBeNull();
    unmount();
    render(
      <Wrapper
        field={makeField({
          options: { choices: ["Developer"], allowCustom: true },
        })}
      />,
    );
    open();
    fireEvent.change(screen.getByPlaceholderText("Search..."), {
      target: { value: "Data Scientist" },
    });
    fireEvent.click(screen.getByText(/Add .Data Scientist./));
    expect(trigger()).toHaveTextContent("Data Scientist");
  });

  test("multi select picks several values, stays open and shows them all", () => {
    render(<Wrapper field={makeField({ fieldType: "multi_select" })} />);
    expect(trigger()).toHaveTextContent("Select options");
    open();
    fireEvent.click(option("Developer"));
    fireEvent.click(option("Manager"));
    const field = trigger();
    expect(field).toHaveTextContent("Developer");
    expect(field).toHaveTextContent("Manager");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.getByText("2 options selected")).toBeInTheDocument();
    fireEvent.click(option("Developer"));
    expect(field).not.toHaveTextContent("Developer");
  });

  test("multi select honours the maximum", () => {
    render(
      <Wrapper
        field={makeField({
          fieldType: "multi_select",
          options: { choices: ["A", "B", "C"], max: 2 },
        })}
      />,
    );
    open();
    fireEvent.click(option("A"));
    fireEvent.click(option("B"));
    expect(option("C")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Select up to 2 options (2/2 selected)")).toBeInTheDocument();
  });

  test("multi select can add a custom answer and clear everything", () => {
    render(
      <Wrapper
        field={makeField({
          fieldType: "multi_select",
          options: { choices: ["Figma"], allowCustom: true },
        })}
      />,
    );
    open();
    fireEvent.change(screen.getByPlaceholderText("Search..."), {
      target: { value: "Sketch" },
    });
    fireEvent.click(screen.getByText(/Add .Sketch./));
    expect(trigger()).toHaveTextContent("Sketch");
    fireEvent.click(screen.getByRole("button", { name: "Clear", hidden: true }));
    expect(trigger()).toHaveTextContent("Select options");
  });

  test("a legacy multi_select saved with isMulti: false still answers with one value", () => {
    render(
      <Wrapper
        field={makeField({
          fieldType: "multi_select",
          options: { choices: ["Gold", "Silver"], isMulti: false },
        })}
      />,
    );
    expect(trigger()).toHaveTextContent("Select an option");
    open();
    fireEvent.click(option("Gold"));
    open();
    fireEvent.click(option("Silver"));
    expect(trigger()).toHaveTextContent("Silver");
    expect(trigger()).not.toHaveTextContent("Gold");
  });

  test("clicking outside closes a multi select that stays open after picking", async () => {
    render(
      <div>
        <button type="button" data-testid="outside">
          outside
        </button>
        <Wrapper field={makeField({ fieldType: "multi_select" })} />
      </div>,
    );
    open();
    fireEvent.click(option("Developer"));
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    await new Promise((resolve) => setTimeout(resolve, 20));
    screen
      .getByTestId("outside")
      .dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("option")).toBeNull();
    expect(trigger()).toHaveTextContent("Developer");
  });});
