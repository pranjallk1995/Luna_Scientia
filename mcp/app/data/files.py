"""SQL over the files kept with entries."""

from typing import Any

from app.data.database import Database

Row = dict[str, Any]
CARD = "file_id::text, entry_id::text, name, media_type, size, created_at::text"


class FileRepository:
    def __init__(self, database: Database) -> None:
        self.database = database

    def list(self, entry_id: str) -> list[Row]:
        with self.database.connect() as connection:
            return connection.execute(
                f"SELECT {CARD} FROM files WHERE entry_id = %s ORDER BY created_at, name", (entry_id,)
            ).fetchall()

    def add(self, entry_id: str, name: str, media_type: str, data: bytes, most: int) -> Row | None:
        """Keep a file, replacing one of the same name; None when the entry already has ``most`` others."""
        with self.database.connect() as connection:
            # Holding the entry's row keeps two uploads at once from both getting past the count.
            connection.execute("SELECT 1 FROM entries WHERE entry_id = %s FOR UPDATE", (entry_id,))
            connection.execute("DELETE FROM files WHERE entry_id = %s AND name = %s", (entry_id, name))
            count = connection.execute("SELECT count(*) AS n FROM files WHERE entry_id = %s", (entry_id,)).fetchone()
            if count["n"] >= most:
                connection.rollback()
                return None
            return connection.execute(
                f"""INSERT INTO files (entry_id, name, media_type, size, data) VALUES (%s, %s, %s, %s, %s)
                    RETURNING {CARD}""",
                (entry_id, name, media_type, len(data), data),
            ).fetchone()

    def get(self, file_id: str) -> Row | None:
        with self.database.connect() as connection:
            return connection.execute(f"SELECT {CARD}, data FROM files WHERE file_id = %s", (file_id,)).fetchone()

    def delete(self, file_id: str) -> bool:
        with self.database.connect() as connection:
            return connection.execute("DELETE FROM files WHERE file_id = %s", (file_id,)).rowcount > 0
