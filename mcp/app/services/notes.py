"""Notes: the person's own rich text, kept beside the entries.

The editor sends HTML; only a small set of formatting tags survives, so a note can never carry a script.
"""

import re
from typing import Any
from uuid import UUID

import nh3

from app.data.notes import NoteRepository, Row
from app.services.application import NotFoundError

NO_NOTE = "There is no such note."
MAX_TITLE = 200
MAX_CONTENT = 200_000
TAGS = {
    "p", "br", "div", "strong", "b", "em", "i", "u", "s", "strike", "mark", "code", "pre", "blockquote",
    "h1", "h2", "h3", "ul", "ol", "li", "a", "hr", "sub", "sup",
}
ATTRIBUTES = {"a": {"href", "title"}}
OPENING_BLOCK = re.compile(r"<(p|div|li|h[1-3]|ul|ol|blockquote|pre)[\s>]", re.IGNORECASE)
BLOCKS = ("</p>", "</div>", "</li>", "</h1>", "</h2>", "</h3>", "</blockquote>", "</pre>", "<br>")


def clean(html: str) -> str:
    return nh3.clean(html, tags=TAGS, attributes=ATTRIBUTES, url_schemes={"http", "https", "mailto"})


def plain_text(html: str) -> str:
    """The words of a note, one line per block, for its preview and for finding it.

    A block starts a line as well as ending one: browsers put the first line of a note outside any block.
    """
    html = OPENING_BLOCK.sub(lambda match: f"\n{match.group(0)}", html)
    for block in BLOCKS:
        html = html.replace(block, f"{block}\n")
    text = nh3.clean(html, tags=set())
    for entity, character in (("&nbsp;", " "), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&#39;", "'"),
                              ("&amp;", "&")):
        text = text.replace(entity, character)
    return "\n".join(" ".join(line.split()) for line in text.splitlines() if line.strip())


def note_id_of(note_id: str) -> str:
    try:
        return str(UUID(note_id))
    except ValueError:
        raise NotFoundError(NO_NOTE) from None


class NoteService:
    def __init__(self, notes: NoteRepository) -> None:
        self.notes = notes

    @staticmethod
    def prepare(changes: dict[str, Any]) -> Row:
        fields: Row = {}
        if "title" in changes:
            title = " ".join(str(changes["title"]).split())
            if len(title) > MAX_TITLE:
                raise ValueError(f"A title can have at most {MAX_TITLE} characters.")
            fields["title"] = title
        if "content" in changes:
            content = clean(str(changes["content"]))
            if len(content) > MAX_CONTENT:
                raise ValueError("This note is too long.")
            fields["content"], fields["plain"] = content, plain_text(content)
        if "pinned" in changes:
            fields["pinned"] = bool(changes["pinned"])
        return fields

    def list(self, text: str = "") -> dict[str, Any]:
        return {"notes": self.notes.list(" ".join(text.split())[:200])}

    def read(self, note_id: str) -> Row:
        row = self.notes.get(note_id_of(note_id))
        if not row:
            raise NotFoundError(NO_NOTE)
        return row

    def create(self, changes: dict[str, Any]) -> Row:
        return self.notes.add({"title": "", "content": "", "plain": "", "pinned": False, **self.prepare(changes)})

    def update(self, note_id: str, changes: dict[str, Any]) -> Row:
        fields = self.prepare(changes)
        if not fields:
            return self.read(note_id)
        row = self.notes.update(note_id_of(note_id), fields)
        if not row:
            raise NotFoundError(NO_NOTE)
        return row

    def delete(self, note_id: str) -> None:
        if not self.notes.delete(note_id_of(note_id)):
            raise NotFoundError(NO_NOTE)
