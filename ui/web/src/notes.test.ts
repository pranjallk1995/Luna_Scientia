import { describe, expect, it } from "vitest";

import { isLink, noteTitle } from "./notes";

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

describe("isLink", () => {
  it("keeps web and mail links as the old pattern did", () => {
    for (const good of ["https://example.com", "http://a.b", "HTTPS://Example.org/x?y=1", "mailto:me@example.com"]) {
      expect(isLink(good)).toBe(true);
    }
    for (const bad of ["https://", "https://example", "https://.com", "https://com.", "ftp://a.b", "mailto:@x",
                       "mailto:me@", "https://a b.com", "example.com"]) {
      expect(isLink(bad)).toBe(false);
    }
  });
});
