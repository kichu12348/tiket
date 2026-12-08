import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import {
  clearFormDraft,
  getFormDraftKey,
  readFormDraft,
  writeFormDraft,
} from "../formDraft";

afterEach(() => localStorage.clear());

describe("formDraft", () => {
  test("stores non-empty answers as stringified JSON under the event key", () => {
    writeFormDraft("evt-1", {
      a: "Priya",
      b: "  ",
      c: ["x", "y"],
      d: [],
      e: 5,
    });
    expect(localStorage.getItem(getFormDraftKey("evt-1"))).toBe(
      JSON.stringify({ a: "Priya", c: ["x", "y"] }),
    );
  });

  test("reads back only the allowed field ids", () => {
    writeFormDraft("evt-1", { a: "Priya", gone: "old" });
    expect(readFormDraft("evt-1", ["a", "b"])).toEqual({ a: "Priya" });
    expect(readFormDraft("evt-2", ["a"])).toEqual({});
  });

  test("removes the key when nothing is left to save", () => {
    writeFormDraft("evt-1", { a: "Priya" });
    writeFormDraft("evt-1", { a: "" });
    expect(localStorage.getItem(getFormDraftKey("evt-1"))).toBeNull();
  });

  test("ignores corrupt or wrongly shaped data", () => {
    localStorage.setItem(getFormDraftKey("evt-1"), "{not json");
    expect(readFormDraft("evt-1", ["a"])).toEqual({});
    localStorage.setItem(getFormDraftKey("evt-1"), JSON.stringify(["a"]));
    expect(readFormDraft("evt-1", ["a"])).toEqual({});
    localStorage.setItem(
      getFormDraftKey("evt-1"),
      JSON.stringify({ a: 3, b: { x: 1 }, c: "ok" }),
    );
    expect(readFormDraft("evt-1", ["a", "b", "c"])).toEqual({ c: "ok" });
  });

  test("clearFormDraft deletes the saved draft", () => {
    writeFormDraft("evt-1", { a: "Priya" });
    clearFormDraft("evt-1");
    expect(localStorage.getItem(getFormDraftKey("evt-1"))).toBeNull();
  });
});
