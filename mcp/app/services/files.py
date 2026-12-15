"""Files kept with an entry: the notebook a chapter was worked through in, a script, a dataset, a PDF."""

import json
import mimetypes
import re
from typing import Any
from uuid import UUID

from app.core.config import AppConfig
from app.data.files import FileRepository, Row
from app.services.application import NotFoundError, ScientiaService

NO_FILE = "There is no such file."
MAX_NAME = 200
# Shown in the browser as they are; anything else (HTML, SVG, scripts) only downloads, so a file can never run as
# part of the page.
SHOWN = {
    "application/json", "application/x-ipynb+json", "application/pdf", "text/plain", "text/csv", "text/markdown",
    "image/png", "image/jpeg", "image/gif", "image/webp",
}
TYPES = {".ipynb": "application/x-ipynb+json", ".md": "text/markdown", ".py": "text/plain", ".csv": "text/csv"}
UNSAFE_NAME = re.compile(r"[\x00-\x1f/\\\"]")


def clean_name(name: str) -> str:
    """The file's own name: no folders, no control characters or quotes, not too long."""
    name = UNSAFE_NAME.sub("_", name.replace("\\", "/").rsplit("/", 1)[-1]).strip().strip(".")
    if not name:
        raise ValueError("A file needs a name.")
    if len(name) > MAX_NAME:
        stem, dot, extension = name.rpartition(".")
        name = f"{stem[:MAX_NAME - len(extension) - 1]}.{extension}" if dot and len(extension) < 12 else name[:MAX_NAME]
    return name


def media_type_of(name: str) -> str:
    extension = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
    return TYPES.get(extension) or mimetypes.guess_type(name)[0] or "application/octet-stream"


def shown_type(media_type: str) -> str:
    """The type a file is served as: its own when it is safe to show, otherwise one that only downloads."""
    return media_type if media_type in SHOWN else "application/octet-stream"


class FileService:
    def __init__(self, files: FileRepository, entries: ScientiaService) -> None:
        self.files = files
        self.entries = entries

    @staticmethod
    def checked_id(file_id: str) -> str:
        try:
            return str(UUID(file_id))
        except ValueError:
            raise NotFoundError(NO_FILE) from None

    def list(self, entry_id: str) -> dict[str, Any]:
        entry = self.entries.read(entry_id)
        return {"files": self.files.list(entry["entry_id"])}

    def add(self, entry_id: str, name: str, data: bytes) -> Row:
        entry = self.entries.read(entry_id)
        name = clean_name(name)
        if not data:
            raise ValueError("That file is empty.")
        if len(data) > AppConfig.MAX_FILE_BYTES:
            raise ValueError(f"A file holds at most {AppConfig.MAX_FILE_BYTES // (1024 * 1024)} MB.")
        media_type = media_type_of(name)
        if media_type == "application/x-ipynb+json":
            check_notebook(data)
        row = self.files.add(entry["entry_id"], name, media_type, data, AppConfig.MAX_FILES_PER_ENTRY)
        if row is None:
            raise ValueError(f"An entry keeps at most {AppConfig.MAX_FILES_PER_ENTRY} files.")
        return row

    def get(self, file_id: str) -> Row:
        row = self.files.get(self.checked_id(file_id))
        if row is None:
            raise NotFoundError(NO_FILE)
        return row

    def delete(self, file_id: str) -> None:
        if not self.files.delete(self.checked_id(file_id)):
            raise NotFoundError(NO_FILE)


def check_notebook(data: bytes) -> None:
    """A notebook is shown cell by cell, so it has to be one: JSON with a list of cells."""
    try:
        notebook = json.loads(data)
    except ValueError:
        raise ValueError("That .ipynb file is not a notebook: it is not JSON.") from None
    if not isinstance(notebook, dict) or not isinstance(notebook.get("cells"), list):
        raise ValueError("That .ipynb file is not a notebook: it has no cells.")
