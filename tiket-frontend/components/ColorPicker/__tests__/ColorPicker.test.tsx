import "@/happydom";
import { afterEach, describe, expect, mock, test } from "bun:test";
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

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import ColorPicker from "@/components/ColorPicker";
import { generateBrandTheme } from "@/lib/color";

const SWATCHES = ["#aa3355", "#2255cc", "#33aa77"];

function openPicker() {
  fireEvent.click(screen.getByText("Theme Color"));
}

describe("ColorPicker", () => {
  afterEach(() => {
    cleanup();
  });

  test("renders one clickable button per swatch and calls onChange with that color", async () => {
    const onChange = mock((_color: string) => {});
    render(
      <ColorPicker value="#52525b" onChange={onChange} swatches={SWATCHES} />,
    );
    openPicker();

    for (const c of SWATCHES) {
      expect(
        screen.getAllByLabelText(`Select extracted color ${c}`),
      ).toHaveLength(1);
    }

    fireEvent.click(screen.getByLabelText("Select extracted color #2255cc"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("#2255cc"), {
      timeout: 2000,
    });
  });

  test("renders no extracted swatch buttons when swatches is omitted", () => {
    render(<ColorPicker value="#52525b" onChange={() => {}} />);
    openPicker();
    expect(screen.queryByLabelText(/Select extracted color/)).toBeNull();
  });

  test("applies all generateBrandTheme variables to bgRef on color change", () => {
    const el = document.createElement("div");
    const bgRef = { current: el };
    render(
      <ColorPicker
        value="#52525b"
        onChange={() => {}}
        bgRef={bgRef}
        swatches={SWATCHES}
      />,
    );
    openPicker();
    fireEvent.click(screen.getByLabelText("Select extracted color #aa3355"));

    const expected = generateBrandTheme("#aa3355");
    expect(Object.keys(expected).length).toBe(55);
    for (const [key, val] of Object.entries(expected)) {
      expect(bgRef.current.style.getPropertyValue(key)).toBe(val);
    }
    expect(bgRef.current.style.getPropertyValue("--brand-bg-color")).toBe(
      expected["--brand-bg-color"],
    );
  });

  test("does not render a Transparent Background action", () => {
    render(
      <ColorPicker
        value="#52525b"
        onChange={() => {}}
        reset={() => {}}
        swatches={SWATCHES}
      />,
    );
    openPicker();
    expect(screen.queryByText(/transparent/i)).toBeNull();
    expect(screen.queryByLabelText(/transparent/i)).toBeNull();
  });

  test("renders the reset action with its label and calls reset", () => {
    const reset = mock(() => {});
    render(<ColorPicker value="#52525b" onChange={() => {}} reset={reset} />);
    openPicker();
    fireEvent.click(screen.getByText("Reset to Image Color"));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  test("does not render the reset action when reset is omitted", () => {
    render(<ColorPicker value="#52525b" onChange={() => {}} />);
    openPicker();
    expect(screen.queryByText("Reset to Image Color")).toBeNull();
  });
});
