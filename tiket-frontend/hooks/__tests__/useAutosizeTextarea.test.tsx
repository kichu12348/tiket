import "@/happydom";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { useRef, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { useAutosizeTextarea } from "../useAutosizeTextarea";

const LINE = 20;
const original = Object.getOwnPropertyDescriptor(
  HTMLTextAreaElement.prototype,
  "scrollHeight",
);

/** happy-dom doesn't lay out text, so give each line a fixed height. */
beforeEach(() => {
  Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return Math.max(1, this.value.split("\n").length) * LINE;
    },
  });
});

afterEach(() => {
  if (original) {
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", original);
  } else {
    delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight;
  }
});

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutosizeTextarea(ref, value);
  return (
    <textarea
      ref={ref}
      aria-label="bio"
      rows={1}
      value={value}
      onChange={(e) => setValue(e.target.value)}
    />
  );
}

const box = () => screen.getByLabelText("bio") as HTMLTextAreaElement;

describe("useAutosizeTextarea", () => {
  test("fits the initial content", () => {
    render(<Harness initial={"one\ntwo\nthree"} />);
    expect(box().style.height).toBe(`${3 * LINE}px`);
  });

  test("an empty box is one line tall", () => {
    render(<Harness />);
    expect(box().style.height).toBe(`${LINE}px`);
  });

  test("grows when Enter adds a line and shrinks when it is removed", () => {
    render(<Harness initial="one" />);
    expect(box().style.height).toBe(`${LINE}px`);

    fireEvent.change(box(), { target: { value: "one\ntwo" } });
    expect(box().style.height).toBe(`${2 * LINE}px`);

    fireEvent.change(box(), { target: { value: "one\ntwo\nthree\nfour" } });
    expect(box().style.height).toBe(`${4 * LINE}px`);

    fireEvent.change(box(), { target: { value: "one" } });
    expect(box().style.height).toBe(`${LINE}px`);
  });
});
