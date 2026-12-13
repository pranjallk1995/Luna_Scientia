import {
  ArrowLeft,
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListOrdered,
  Pilcrow,
  Pin,
  PinOff,
  Plus,
  Quote,
  RemoveFormatting,
  Search,
  Strikethrough,
  Trash2,
  Underline,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useCreateNote, useDeleteNote, useNote, useNotes, useUpdateNote, type Note, type NoteChange } from "../api";
import { shortDate } from "../format";
import { request } from "../http";
import { messageOf, remember } from "../lib";
import { noteTitle } from "../notes";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { focusOnMount } from "../focus";
import { useToast } from "./Toasts";

const NOTE_KEY = "scientia-note";
const TYPING_MS = 350;
/** How long typing must pause before a note is saved. */
const SAVE_MS = 800;

type Tool = { label: string; icon: LucideIcon; command: string; value?: string; shortcut?: string };

const TOOLS: Tool[][] = [
  [
    { label: "Bold", icon: Bold, command: "bold", shortcut: "Ctrl+B" },
    { label: "Italic", icon: Italic, command: "italic", shortcut: "Ctrl+I" },
    { label: "Underline", icon: Underline, command: "underline", shortcut: "Ctrl+U" },
    { label: "Strikethrough", icon: Strikethrough, command: "strikeThrough" },
  ],
  [
    { label: "Heading", icon: Heading2, command: "formatBlock", value: "<h2>" },
    { label: "Subheading", icon: Heading3, command: "formatBlock", value: "<h3>" },
    { label: "Paragraph", icon: Pilcrow, command: "formatBlock", value: "<p>" },
  ],
  [
    { label: "Bulleted list", icon: List, command: "insertUnorderedList" },
    { label: "Numbered list", icon: ListOrdered, command: "insertOrderedList" },
    { label: "Quote", icon: Quote, command: "formatBlock", value: "<blockquote>" },
    { label: "Code block", icon: Code, command: "formatBlock", value: "<pre>" },
  ],
];
/** The tools whose state the toolbar shows as pressed. */
const STATEFUL = new Set(["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"]);

function rememberNote(id: string) {
  remember(NOTE_KEY, id);
}

function rememberedNote(): string {
  try {
    const id = localStorage.getItem(NOTE_KEY) ?? "";
    return /^[0-9a-f-]{36}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/** The person's own notes: a list to find them in, and one open to write in. */
export function Notes() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(rememberedNote);
  const [phoneView, setPhoneView] = useState<"list" | "editor">(() => (rememberedNote() ? "editor" : "list"));
  const notes = useNotes(query);
  const create = useCreateNote();
  const toast = useToast();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const open = useCallback((id: string) => {
    rememberNote(id);
    setOpenId(id);
    setPhoneView(id ? "editor" : "list");
  }, []);

  const startNote = () =>
    create.mutate({}, {
      onSuccess: (note) => open(note.note_id),
      onError: (error) => toast(messageOf(error, "A note could not be started.")),
    });

  const list = notes.data?.notes ?? [];

  return (
    <div className="ls-notes" data-view={phoneView}>
      <aside className="ls-panel ls-note-list" aria-label="Notes">
        <div className="ls-note-tools">
          <div className="ls-search">
            <Search size={17} aria-hidden="true" />
            <input
              className="lv-input"
              type="search"
              aria-label="Search notes"
              placeholder="Find a note…"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <button className="lv-button lv-button-primary" type="button" onClick={startNote} disabled={create.isPending}>
            <Plus size={17} />
            New note
          </button>
        </div>
        {notes.error && <p className="lv-alert lv-alert-error">{messageOf(notes.error, "Your notes could not be loaded.")}</p>}
        {notes.data && list.length === 0 && (
          <p className="lv-caption">{query ? "No note holds that." : "No notes yet. Start one with New note."}</p>
        )}
        <ul className="ls-note-items">
          {list.map((note) => (
            <li key={note.note_id}>
              <button
                type="button"
                className={note.note_id === openId ? "ls-note-item ls-note-open" : "ls-note-item"}
                aria-current={note.note_id === openId ? "true" : undefined}
                onClick={() => open(note.note_id)}
              >
                <span className="ls-note-name">
                  {note.pinned && <Pin size={13} aria-label="Pinned" />}
                  {noteTitle(note.title, note.preview)}
                </span>
                {note.preview && <span className="ls-note-preview">{note.preview}</span>}
                <span className="ls-meta">{shortDate(note.updated_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {openId ? (
        <OpenNote key={openId} id={openId} onClose={() => open("")} />
      ) : (
        <section className="ls-panel ls-note-empty">
          <p className="lv-caption">Choose a note, or start a new one.</p>
        </section>
      )}
    </div>
  );
}

function OpenNote({ id, onClose }: { id: string; onClose: () => void }) {
  const note = useNote(id);
  if (note.error) {
    return (
      <section className="ls-panel ls-note-empty">
        <p className="lv-alert lv-alert-error">{messageOf(note.error, "This note could not be opened.")}</p>
        <button className="lv-button" type="button" onClick={onClose}>
          <ArrowLeft size={17} />
          Back to notes
        </button>
      </section>
    );
  }
  if (!note.data) return <section className="ls-panel ls-note-empty"><p className="lv-caption">Opening…</p></section>;
  return <NoteEditor note={note.data} onClose={onClose} />;
}

/** Saves a little after typing stops, and whatever is left when the note closes or the tab is hidden. */
function useAutosave(id: string) {
  const update = useUpdateNote(id);
  const pending = useRef<NoteChange>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [dirty, setDirty] = useState(false);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const change = pending.current;
    if (Object.keys(change).length === 0) return;
    pending.current = {};
    update.mutate(change, { onSettled: () => setDirty(Object.keys(pending.current).length > 0) });
  }, [update]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  const change = useCallback((next: NoteChange) => {
    pending.current = { ...pending.current, ...next };
    setDirty(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SAVE_MS);
  }, []);

  useEffect(() => {
    // A hidden tab may be closed without warning, so its last words go out with keepalive.
    const leave = () => {
      if (document.visibilityState !== "hidden" || Object.keys(pending.current).length === 0) return;
      clearTimeout(timer.current);
      const body = JSON.stringify(pending.current);
      pending.current = {};
      void request(`/api/notes/${id}`, { method: "PUT", body, keepalive: true }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      flushRef.current();
    };
  }, [id]);

  /** Drops what was not yet saved, for a note being deleted. */
  const discard = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = {};
  }, []);

  const status = update.isError && !dirty ? "error" : dirty || update.isPending ? "saving" : "saved";
  return { change, flush, discard, status, error: update.error, saveNow: update.mutateAsync };
}

function NoteEditor({ note, onClose }: { note: Note; onClose: () => void }) {
  const [title, setTitle] = useState(note.title);
  const [pinned, setPinned] = useState(note.pinned);
  const [pressed, setPressed] = useState<Set<string>>(new Set());
  const [linking, setLinking] = useState<Range | null>(null);
  const [deleting, setDeleting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { change, flush, discard, status, error, saveNow } = useAutosave(note.note_id);
  const remove = useDeleteNote(note.note_id);
  const toast = useToast();

  useEffect(() => {
    // The editor owns its text once open: setting it again on every save would move the cursor.
    if (box.current) box.current.innerHTML = note.content;
    // New lines become paragraphs, not the browser's default divs.
    document.execCommand("defaultParagraphSeparator", false, "p");
    if (!note.title && !note.content) box.current?.focus();
  }, []);

  useEffect(() => {
    const follow = () => {
      if (!box.current?.contains(document.getSelection()?.anchorNode ?? null)) return;
      setPressed(new Set([...STATEFUL].filter((command) => document.queryCommandState(command))));
    };
    document.addEventListener("selectionchange", follow);
    return () => document.removeEventListener("selectionchange", follow);
  }, []);

  const typed = () => change({ content: box.current?.innerHTML ?? "" });

  const run = (command: string, value?: string) => {
    box.current?.focus();
    document.execCommand(command, false, value);
    typed();
  };

  const startLink = () => {
    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if (!range || !box.current?.contains(range.commonAncestorContainer) || range.collapsed) {
      toast("Select the words to link first.");
      return;
    }
    setLinking(range.cloneRange());
  };

  const addLink = (url: string) => {
    if (!linking) return;
    const selection = document.getSelection();
    box.current?.focus();
    selection?.removeAllRanges();
    selection?.addRange(linking);
    document.execCommand("createLink", false, url);
    setLinking(null);
    typed();
  };

  const togglePin = () => {
    flush();
    setPinned(!pinned);
    saveNow({ pinned: !pinned }).catch((failure) => {
      setPinned(pinned);
      toast(messageOf(failure, "That could not be changed."));
    });
  };

  return (
    <section className="ls-panel ls-note-editor" aria-label="Note">
      <div className="ls-note-bar">
        <button className="lv-icon-button ls-note-back" type="button" aria-label="Back to notes" onClick={onClose}>
          <ArrowLeft size={18} />
        </button>
        <input
          className="ls-note-title"
          aria-label="Title"
          placeholder="Untitled note"
          maxLength={200}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            change({ title: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              box.current?.focus();
            }
          }}
        />
        <span className={`ls-note-status ls-note-${status}`} role="status">
          {status === "saving" ? "Saving…" : status === "error" ? "Not saved" : "Saved"}
        </span>
        <button
          className={pinned ? "lv-icon-button lv-button-active" : "lv-icon-button"}
          type="button"
          aria-label={pinned ? "Unpin" : "Pin to the top"}
          aria-pressed={pinned}
          title={pinned ? "Unpin" : "Pin to the top"}
          onClick={togglePin}
        >
          {pinned ? <PinOff size={17} /> : <Pin size={17} />}
        </button>
        <button className="lv-icon-button" type="button" aria-label="Delete note" title="Delete note" onClick={() => setDeleting(true)}>
          <Trash2 size={17} />
        </button>
      </div>
      {status === "error" && <p className="lv-alert lv-alert-error">{messageOf(error, "This note could not be saved.")}</p>}
      <div className="ls-note-toolbar" role="toolbar" aria-label="Formatting">
        {TOOLS.map((group, index) => (
          <div className="ls-note-group" key={index}>
            {group.map(({ label, icon: Icon, command, value, shortcut }) => (
              <button
                key={label}
                type="button"
                className={pressed.has(command) ? "lv-icon-button lv-button-active" : "lv-icon-button"}
                aria-label={label}
                aria-pressed={STATEFUL.has(command) ? pressed.has(command) : undefined}
                title={shortcut ? `${label} (${shortcut})` : label}
                // Keep the selection in the text while the button is pressed.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => run(command, value)}
              >
                <Icon size={16} />
              </button>
            ))}
          </div>
        ))}
        <div className="ls-note-group">
          <button className="lv-icon-button" type="button" aria-label="Link" title="Link" onMouseDown={(event) => event.preventDefault()} onClick={startLink}>
            <Link size={16} />
          </button>
          <button
            className="lv-icon-button"
            type="button"
            aria-label="Clear formatting"
            title="Clear formatting"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run("removeFormat")}
          >
            <RemoveFormatting size={16} />
          </button>
        </div>
      </div>
      <div
        ref={box}
        className="ls-note-text"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Note text"
        data-placeholder="Write here…"
        suppressContentEditableWarning
        onInput={typed}
        onBlur={flush}
      />
      <p className="ls-meta ls-note-dates">
        Started {shortDate(note.created_at)}
      </p>
      {linking && <LinkDialog onAdd={addLink} onClose={() => setLinking(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete note"
          message="This deletes the note for good:"
          subject={noteTitle(title, box.current?.innerText ?? "")}
          action="Delete"
          icon={Trash2}
          run={async () => {
            discard();
            await remove.mutateAsync();
            toast("Note deleted");
            onClose();
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </section>
  );
}

function LinkDialog({ onAdd, onClose }: { onAdd: (url: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState("https://");
  const valid = /^(https?:\/\/[^\s]+\.[^\s]+|mailto:[^\s]+@[^\s]+)$/i.test(url.trim());
  return (
    <Dialog title="Add a link" onClose={onClose}>
      <form
        className="lv-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onAdd(url.trim());
        }}
      >
        <label className="lv-field">
          Address
          <input className="lv-input" type="url" value={url} onChange={(event) => setUrl(event.target.value)} ref={focusOnMount} />
        </label>
        <div className="lv-confirm-actions">
          <button className="lv-button" type="button" onClick={onClose}>Cancel</button>
          <button className="lv-button lv-button-primary" type="submit" disabled={!valid}>
            <Link size={17} />
            Add link
          </button>
        </div>
      </form>
    </Dialog>
  );
}
