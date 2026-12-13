"""SQL over the person's notes."""

from typing import Any

from app.data.database import Database

Row = dict[str, Any]
FIELDS = "note_id::text, title, pinned, created_at::text, updated_at::text"
PREVIEW = f"{FIELDS}, left(plain, 180) AS preview"


class NoteRepository:
    def __init__(self, database: Database) -> None:
        self.database = database

    def list(self, text: str) -> list[Row]:
        """Pinned notes first, then the newest changed; only those holding ``text``, when given."""
        with self.database.connect() as connection:
            return connection.execute(
                f"""SELECT {PREVIEW} FROM notes
                    WHERE %(text)s = '' OR title ILIKE %(like)s OR plain ILIKE %(like)s
                    ORDER BY pinned DESC, updated_at DESC, note_id""",
                {"text": text, "like": f"%{escape_like(text)}%"},
            ).fetchall()

    def get(self, note_id: str) -> Row | None:
        with self.database.connect() as connection:
            return connection.execute(
                f"SELECT {FIELDS}, content FROM notes WHERE note_id = %s", (note_id,)
            ).fetchone()

    def add(self, fields: Row) -> Row:
        with self.database.connect() as connection:
            return connection.execute(
                f"""INSERT INTO notes (title, content, plain, pinned)
                    VALUES (%(title)s, %(content)s, %(plain)s, %(pinned)s) RETURNING {FIELDS}, content""",
                fields,
            ).fetchone()

    def update(self, note_id: str, fields: Row) -> Row | None:
        """Change only the given fields; pinning alone keeps updated_at."""
        assignments = [f"{name} = %({name})s" for name in ("title", "content", "plain", "pinned") if name in fields]
        if set(fields) - {"pinned"}:
            assignments.append("updated_at = now()")
        with self.database.connect() as connection:
            return connection.execute(
                f"UPDATE notes SET {', '.join(assignments)} WHERE note_id = %(note_id)s RETURNING {FIELDS}, content",
                {**fields, "note_id": note_id},
            ).fetchone()

    def delete(self, note_id: str) -> bool:
        with self.database.connect() as connection:
            return connection.execute("DELETE FROM notes WHERE note_id = %s", (note_id,)).rowcount > 0


def escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
