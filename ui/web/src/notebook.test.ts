import { describe, expect, it } from "vitest";

import { fileSize, isNotebook, parseNotebook } from "./notebook";

describe("notebooks", () => {
  it("read markdown, code and what the code printed and drew", () => {
    const cells = parseNotebook({
      cells: [
        { cell_type: "markdown", source: ["# Circles\n", "Some *text*"] },
        {
          cell_type: "code", execution_count: 3, source: "print(1)",
          outputs: [
            { output_type: "stream", name: "stdout", text: ["1\n"] },
            { output_type: "display_data", data: { "image/png": "iVBOR\nw0K", "text/plain": "<Figure>" } },
            { output_type: "execute_result", data: { "text/plain": ["42"] } },
            { output_type: "display_data", data: { "text/html": "<b>dropped</b>" } },
          ],
        },
        { cell_type: "raw", source: "skipped" },
      ],
    });
    expect(cells).toEqual([
      { kind: "markdown", text: "# Circles\nSome *text*" },
      {
        kind: "code", source: "print(1)", count: 3,
        outputs: [
          { kind: "text", text: "1\n", error: false },
          { kind: "image", src: "data:image/png;base64,iVBORw0K" },
          { kind: "text", text: "42" },
        ],
      },
    ]);
  });

  it("keep a Plotly chart to draw, with its picture for when it cannot be", () => {
    const type = "application/vnd.plotly.v1+json";
    const figure = { data: [{ type: "scatter3d" }], layout: { height: 520 }, frames: [{ name: "1" }] };
    const [cell] = parseNotebook({ cells: [{ cell_type: "code", source: "", outputs: [
      { output_type: "display_data", data: { [type]: { ...figure, config: { plotlyServerURL: "https://example.com" } }, "image/png": "iVBOR", "text/html": "<script>" } },
      { output_type: "display_data", data: { [type]: { data: [] } } },
      { output_type: "display_data", data: { [type]: "broken", "text/plain": "Figure" } },
    ] }] });
    expect(cell).toMatchObject({ outputs: [
      { kind: "plot", figure, still: "data:image/png;base64,iVBOR" },
      { kind: "plot", figure: { data: [], layout: {} } },
      { kind: "text", text: "Figure" },
    ] });
    expect(JSON.stringify(cell)).not.toContain("example.com");
  });

  it("show errors without terminal colours, and refuse what is not a notebook", () => {
    const [cell] = parseNotebook({ cells: [{ cell_type: "code", source: "", outputs: [
      { output_type: "error", ename: "RuntimeError", evalue: "bad", traceback: ["\u001b[31mline\u001b[0m"] }] }] });
    expect(cell).toEqual({ kind: "code", source: "", count: null, outputs: [{ kind: "text", text: "RuntimeError: bad\nline", error: true }] });
    expect(() => parseNotebook({ nbformat: 4 })).toThrow("not a notebook");
  });

  it("name sizes and notebooks", () => {
    expect([fileSize(900), fileSize(490_697), fileSize(3 * 1024 * 1024)]).toEqual(["900 B", "479 KB", "3.0 MB"]);
    expect([isNotebook("a.IPYNB"), isNotebook("a.py")]).toEqual([true, false]);
  });
});
