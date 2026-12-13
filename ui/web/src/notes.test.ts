import { describe, expect, it } from "vitest";

import { noteTitle } from "./notes";

describe("noteTitle", () => {
  it("prefers the title, then the first line", () => {
    expect(noteTitle(" Groceries ", "milk")).toBe("Groceries");
    expect(noteTitle("", "  milk\nbread")).toBe("milk");
    expect(noteTitle(" ", " ")).toBe("Untitled note");
  });

  it("cuts long names short", () => {
    expect(noteTitle("x".repeat(80), "")).toBe(`${"x".repeat(59)}…`);
  });
});
