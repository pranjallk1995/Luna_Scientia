"""The files kept with entries: REST routes for the web UI and a tool for AI assistants."""

import base64
import binascii
from typing import Any
from urllib.parse import quote

import anyio
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.config import AppConfig
from app.services.application import NotFoundError
from app.services.files import FileService, shown_type


async def answer(call: Any, status: int = 200) -> Response:
    try:
        return JSONResponse(await anyio.to_thread.run_sync(call), status_code=status)
    except NotFoundError as error:
        return JSONResponse({"error": str(error)}, status_code=404)
    except ValueError as error:
        return JSONResponse({"error": str(error)}, status_code=400)


def disposition(kind: str, name: str) -> str:
    """Content-Disposition with the name both plain (ASCII) and exact (UTF-8)."""
    plain = name.encode("ascii", "replace").decode().replace("?", "_")
    return f"{kind}; filename=\"{plain}\"; filename*=UTF-8''{quote(name)}"


class FilesHTTPRoutes:
    def __init__(self, mcp: FastMCP, files: FileService) -> None:
        self.files = files
        mcp.custom_route("/api/entries/{entry_id}/files", methods=["GET", "POST"])(self.collection)
        mcp.custom_route("/api/files/{file_id}", methods=["GET", "DELETE"])(self.file)

    async def collection(self, request: Request) -> Response:
        """GET lists an entry's files; POST keeps the request body as a file named by ?name=."""
        entry_id = request.path_params["entry_id"]
        if request.method == "GET":
            return await answer(lambda: self.files.list(entry_id))
        body = await request.body()
        if len(body) > AppConfig.MAX_FILE_BYTES:
            return JSONResponse({"error": "That file is too large."}, status_code=413)
        name = request.query_params.get("name", "")
        return await answer(lambda: self.files.add(entry_id, name, body), status=201)

    async def file(self, request: Request) -> Response:
        file_id = request.path_params["file_id"]
        if request.method == "DELETE":
            return await answer(lambda: self.files.delete(file_id) or {"status": "deleted"})
        try:
            row = await anyio.to_thread.run_sync(lambda: self.files.get(file_id))
        except NotFoundError as error:
            return JSONResponse({"error": str(error)}, status_code=404)
        media_type = shown_type(row["media_type"])
        download = request.query_params.get("download") == "1" or media_type == "application/octet-stream"
        return Response(bytes(row["data"]), media_type=media_type, headers={
            "Content-Disposition": disposition("attachment" if download else "inline", row["name"]),
            "X-Content-Type-Options": "nosniff",
        })


class FilesMCPTools:
    def __init__(self, mcp: FastMCP, files: FileService) -> None:
        self.files = files
        mcp.tool(annotations=ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True))(
            self.attach_file)
        mcp.tool(annotations=ToolAnnotations(readOnlyHint=True))(self.list_entry_files)

    async def attach_file(
        self, entry_id: str, name: str, text: str | None = None, content_base64: str | None = None
    ) -> dict[str, Any]:
        """Keep a file with an entry: a notebook (.ipynb, shown cell by cell on the entry's page), a script, a dataset
        or a PDF. Pass text for a text file, or content_base64 for any file; at most 10 MB. A file of the same name is
        replaced. Returns the entry's files."""
        if (text is None) == (content_base64 is None):
            raise ValueError("Give exactly one of text or content_base64.")
        try:
            data = text.encode() if text is not None else base64.b64decode(content_base64 or "", validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("content_base64 is not base64.") from None

        def call() -> dict[str, Any]:
            kept = self.files.add(entry_id, name, data)
            return {"kept": kept, **self.files.list(entry_id)}

        return await anyio.to_thread.run_sync(call)

    async def list_entry_files(self, entry_id: str) -> dict[str, Any]:
        """The files kept with an entry: name, type and size, without their contents."""
        return await anyio.to_thread.run_sync(lambda: self.files.list(entry_id))
