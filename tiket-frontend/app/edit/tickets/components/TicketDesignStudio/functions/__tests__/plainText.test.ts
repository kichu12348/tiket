import { describe, expect, test } from "bun:test";
import { toPlainText } from "../plainText";

describe("toPlainText", () => {
  test("leaves plain text untouched", () => {
    expect(toPlainText("Access to all keynotes\nand lounges")).toBe(
      "Access to all keynotes\nand lounges",
    );
  });

  test("treats empty values as an empty string", () => {
    expect(toPlainText(null)).toBe("");
    expect(toPlainText(undefined)).toBe("");
    expect(toPlainText("")).toBe("");
  });

  test("turns rich text paragraphs and line breaks into new lines", () => {
    expect(toPlainText("<p>First line</p><p>Second<br>line</p>")).toBe(
      "First line\nSecond\nline",
    );
  });

  test("strips formatting tags and decodes common entities", () => {
    expect(
      toPlainText("<p><strong>VIP</strong> &amp; backstage &lt;pass&gt;</p>"),
    ).toBe("VIP & backstage <pass>");
  });

  test("keeps a bare less-than sign that is not a tag", () => {
    expect(toPlainText("Under 18 < not allowed")).toBe(
      "Under 18 < not allowed",
    );
  });
});
