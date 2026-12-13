"""The notes routes behind the web UI; LunaMCP checks the token and the person first."""

from typing import Any

import anyio
from mcp.server.fastmcp import FastMCP
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.services.application import NotFoundError
from app.services.notes import NoteService

EDITABLE = {"title": str, "content": str, "pinned": bool}


class NotesHTTPRoutes:
    def __init__(self, mcp: FastMCP, notes: NoteService) -> None:
        self.notes = notes
        mcp.custom_route("/api/notes", methods=["GET", "POST"])(self.collection)
        mcp.custom_route("/api/notes/{note_id}", methods=["GET", "PUT", "DELETE"])(self.note)

    @staticmethod
    async def answer(call: Any, status: int = 200) -> Response:
        try:
            return JSONResponse(await anyio.to_thread.run_sync(call), status_code=status)
        except NotFoundError as error:
            return JSONResponse({"error": str(error)}, status_code=404)
        except ValueError as error:
            return JSONResponse({"error": str(error)}, status_code=400)

    @staticmethod
    async def changes(request: Request) -> dict[str, Any] | None:
        try:
            body = await request.json()
        except ValueError:
            return None
        if not isinstance(body, dict) or not all(
            isinstance(body[key], kind) for key, kind in EDITABLE.items() if key in body
        ):
            return None
        return {key: body[key] for key in EDITABLE if key in body}

    async def collection(self, request: Request) -> Response:
        if request.method == "GET":
            return await self.answer(lambda: self.notes.list(request.query_params.get("q", "")))
        changes = await self.changes(request)
        if changes is None:
            return JSONResponse({"error": "That note could not be read."}, status_code=400)
        return await self.answer(lambda: self.notes.create(changes), status=201)

    async def note(self, request: Request) -> Response:
        note_id = request.path_params["note_id"]
        if request.method == "GET":
            return await self.answer(lambda: self.notes.read(note_id))
        if request.method == "DELETE":
            return await self.answer(lambda: self.notes.delete(note_id) or {"status": "deleted"})
        changes = await self.changes(request)
        if changes is None:
            return JSONResponse({"error": "That change could not be read."}, status_code=400)
        return await self.answer(lambda: self.notes.update(note_id, changes))
