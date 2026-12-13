/** Small pure helpers for notes. */

/** What a note is called in lists: its title, else its first line, else "Untitled note". */
export function noteTitle(title: string, text: string): string {
  const name = title.trim() || text.trim().split("\n")[0].trim();
  if (!name) return "Untitled note";
  return name.length > 60 ? `${name.slice(0, 59)}…` : name;
}
