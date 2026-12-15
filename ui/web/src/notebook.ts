/** A Jupyter notebook (.ipynb) read into the cells the reader shows, without running anything. */

export type Output =
  | { kind: "text"; text: string; error?: boolean }
  | { kind: "image"; src: string };

export type Cell =
  | { kind: "markdown"; text: string }
  | { kind: "code"; source: string; count: number | null; outputs: Output[] };

/** Only pictures a notebook stores as its own bytes; never one it points to elsewhere. */
const IMAGES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

/** A notebook keeps text either whole or as a list of lines. */
const joined = (text: unknown): string => (Array.isArray(text) ? text.join("") : typeof text === "string" ? text : "");

/** Terminal colour codes in tracebacks ("\x1b[31m") would show as noise. */
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, "");

function output(raw: Record<string, unknown>): Output | null {
  if (raw.output_type === "stream") return { kind: "text", text: joined(raw.text), error: raw.name === "stderr" };
  if (raw.output_type === "error") {
    return { kind: "text", text: plain([`${raw.ename}: ${raw.evalue}`, ...((raw.traceback as string[]) ?? [])].join("\n")), error: true };
  }
  const data = (raw.data ?? {}) as Record<string, unknown>;
  for (const type of IMAGES) {
    const bytes = joined(data[type]).replace(/\s/g, "");
    if (bytes) return { kind: "image", src: `data:${type};base64,${bytes}` };
  }
  const text = joined(data["text/plain"]);
  return text ? { kind: "text", text } : null;
}

export function parseNotebook(json: unknown): Cell[] {
  const cells = (json as { cells?: unknown })?.cells;
  if (!Array.isArray(cells)) throw new Error("This is not a notebook.");
  return cells.flatMap((raw: Record<string, unknown>): Cell[] => {
    const source = joined(raw.source);
    if (raw.cell_type === "markdown") return [{ kind: "markdown", text: source }];
    if (raw.cell_type !== "code") return [];
    const outputs = ((raw.outputs as Record<string, unknown>[]) ?? []).map(output).filter((item): item is Output => item !== null);
    return [{ kind: "code", source, count: typeof raw.execution_count === "number" ? raw.execution_count : null, outputs }];
  });
}

export const isNotebook = (name: string) => name.toLowerCase().endsWith(".ipynb");

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
