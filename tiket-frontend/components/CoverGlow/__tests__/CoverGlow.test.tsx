import "@/happydom";
import { describe, expect, test } from "bun:test";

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
  // Ignore if already unified
}

import { render, screen } from "@testing-library/react";
import CoverGlow from "../index";

describe("CoverGlow", () => {
  test("renders a decorative copy of the cover image", () => {
    render(<CoverGlow src="https://cdn.example.com/cover.png" />);

    const glow = screen.getByTestId("cover-glow");
    expect(glow).toHaveAttribute("src", "https://cdn.example.com/cover.png");
    expect(glow).toHaveAttribute("alt", "");
    expect(glow).toHaveAttribute("aria-hidden", "true");
  });
});
