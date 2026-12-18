/** Small pure helpers for notes. */

/** Whether a link typed in a note is one to keep: http(s) with a dot after the scheme, or mailto with an @, and no
 * spaces. */
export function isLink(text: string): boolean {
  if (/\s/.test(text)) return false;
  const lower = text.toLowerCase();
  if (lower.startsWith("mailto:")) return text.slice(7).slice(1, -1).includes("@");
  const scheme = ["https://", "http://"].find((start) => lower.startsWith(start));
  return scheme !== undefined && text.slice(scheme.length).slice(1, -1).includes(".");
}

/** What a note is called in lists: its title, else its first line, else "Untitled note". */
export function noteTitle(title: string, text: string): string {
  const name = title.trim() || text.trim().split("\n")[0].trim();
  if (!name) return "Untitled note";
  return name.length > 60 ? `${name.slice(0, 59)}…` : name;
}
