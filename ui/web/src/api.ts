/** The backend routes the gateway forwards, and the React Query hooks over them. */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, post, put, remove, request } from "./http";

export type Kind = "chapter" | "summary";

export type Card = {
  entry_id: string;
  kind: Kind;
  title: string;
  summary: string;
  tags: string[];
  source: string;
  source_url: string;
  /** Its picture in Luna Visia; empty while it has none. */
  image_url: string;
  created_at: string;
  updated_at: string;
};

export type Entry = Card & { content: string };

export type Hit = {
  entry_id: string;
  title: string;
  kind: Kind;
  heading: string;
  passage: string;
  image_url: string;
  updated_at: string;
};

/** How the library is ordered; the backend sorts, since it hands out pages. */
export const SORTS = [
  { id: "similarity", label: "Similarity" },
  { id: "newest", label: "Newest changed" },
  { id: "oldest", label: "Oldest changed" },
  { id: "title", label: "Title, A to Z" },
  { id: "title-desc", label: "Title, Z to A" },
] as const;
export type Sort = (typeof SORTS)[number]["id"];

export type Filters = { kind: Kind | ""; tag: string };

export function queryString(values: Record<string, string | number>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== "") params.set(key, String(value));
  return params.toString();
}

export const useEntries = (filters: Filters, sort: Sort, offset: number, enabled: boolean) =>
  useQuery({
    queryKey: ["entries", filters, sort, offset],
    queryFn: () =>
      request<{ entries: Card[]; total: number }>(`/api/entries?${queryString({ ...filters, sort, offset })}`),
    placeholderData: (previous) => previous,
    enabled,
  });

export const useSearch = (q: string, filters: Filters) =>
  useQuery({
    queryKey: ["search", q, filters],
    queryFn: () =>
      request<{ matched_by: string; results: Hit[] }>(`/api/search?${queryString({ q, ...filters })}`),
    enabled: q !== "",
  });

export const useTags = () =>
  useQuery({
    queryKey: ["tags"],
    queryFn: () => request<{ tags: { tag: string; entries: number }[] }>("/api/tags"),
  });

export const useEntry = (id: string) =>
  useQuery({ queryKey: ["entry", id], queryFn: () => request<Entry>(`/api/entries/${id}`) });

export type Change = Pick<Entry, "title" | "summary" | "content" | "kind" | "tags">;

export function useSave(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: Change) => put<Card>(`/api/entries/${id}`, change),
    onSuccess: () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "session" }),
  });
}

export function useDelete(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => remove(`/api/entries/${id}`),
    onSuccess: () => {
      // Stale for the next visit, without asking again for what was just deleted.
      void client.invalidateQueries({ queryKey: ["entry", id], refetchType: "none" });
      return client.invalidateQueries({
        predicate: (query) => ["entries", "search", "tags"].includes(String(query.queryKey[0])),
      });
    },
  });
}

/** A file kept with an entry, without its bytes. */
export type EntryFile = {
  file_id: string;
  entry_id: string;
  name: string;
  media_type: string;
  size: number;
  created_at: string;
};

export const useFiles = (entryId: string) =>
  useQuery({
    queryKey: ["files", entryId],
    queryFn: () => request<{ files: EntryFile[] }>(`/api/entries/${entryId}/files`),
  });

/** Send a file's bytes as they are; the backend names it from ?name=. */
export async function uploadFile(entryId: string, file: File): Promise<EntryFile> {
  const response = await fetch(`/api/entries/${entryId}/files?${queryString({ name: file.name })}`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream" },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.error ?? "That file could not be kept.", response.status);
  return body as EntryFile;
}

export function useUploadFile(entryId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadFile(entryId, file),
    onSuccess: () => client.invalidateQueries({ queryKey: ["files", entryId] }),
  });
}

export function useDeleteFile(entryId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => remove(`/api/files/${fileId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ["files", entryId] }),
  });
}

/** A note in the list: its words cut short, never its formatting. */
export type NoteCard = {
  note_id: string;
  title: string;
  pinned: boolean;
  preview: string;
  created_at: string;
  updated_at: string;
};

/** One note, with its rich text as the HTML the backend cleaned. */
export type Note = Omit<NoteCard, "preview"> & { content: string };

export type NoteChange = Partial<Pick<Note, "title" | "content" | "pinned">>;

export const useNotes = (q: string) =>
  useQuery({
    queryKey: ["notes", q],
    queryFn: () => request<{ notes: NoteCard[] }>(`/api/notes?${queryString({ q })}`),
    placeholderData: (previous) => previous,
  });

export const useNote = (id: string) =>
  useQuery({ queryKey: ["note", id], queryFn: () => request<Note>(`/api/notes/${id}`), enabled: id !== "" });

export function useCreateNote() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: NoteChange) => post<Note>("/api/notes", change),
    onSuccess: (note) => {
      client.setQueryData(["note", note.note_id], note);
      return client.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useUpdateNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: NoteChange) => put<Note>(`/api/notes/${id}`, change),
    onSuccess: (note) => {
      client.setQueryData(["note", id], note);
      return client.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useDeleteNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => remove(`/api/notes/${id}`),
    onSuccess: () => {
      client.removeQueries({ queryKey: ["note", id] });
      return client.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}
