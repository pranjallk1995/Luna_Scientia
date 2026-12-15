"""Files kept with entries: names and types, the service's checks, the REST routes and the MCP tool."""

import asyncio
import base64
import json
import unittest
from unittest import mock

from starlette.testclient import TestClient

from app.core.config import AppConfig
from app.services.application import NotFoundError
from app.services.files import FileService, clean_name, media_type_of, shown_type
from app.transport.files import FilesHTTPRoutes, FilesMCPTools
from mcp.server.fastmcp import FastMCP

ENTRY = "0b7c1f0e-1111-4222-8333-944445555666"
FILE = "1b7c1f0e-1111-4222-8333-944445555666"
NOTEBOOK = json.dumps({"cells": [], "nbformat": 4}).encode()


class NamesTest(unittest.TestCase):
    def test_a_name_loses_folders_quotes_and_control_characters(self):
        self.assertEqual(clean_name("../../etc/passwd"), "passwd")
        self.assertEqual(clean_name("C:\\work\\01 circles.ipynb"), "01 circles.ipynb")
        self.assertEqual(clean_name('a"b\nc.txt'), "a_b_c.txt")
        self.assertEqual(clean_name(f"{'x' * 300}.ipynb"), f"{'x' * 194}.ipynb")
        for empty in ("", "  ", "..", "dir/"):
            with self.assertRaises(ValueError):
                clean_name(empty)

    def test_only_safe_types_show_in_the_browser(self):
        self.assertEqual(media_type_of("a.ipynb"), "application/x-ipynb+json")
        self.assertEqual(media_type_of("a.PNG"), "image/png")
        self.assertEqual(media_type_of("noext"), "application/octet-stream")
        self.assertEqual(shown_type(media_type_of("a.ipynb")), "application/x-ipynb+json")
        for unsafe in ("a.html", "a.svg", "a.js"):
            self.assertEqual(shown_type(media_type_of(unsafe)), "application/octet-stream", unsafe)


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.repository, self.entries = mock.Mock(), mock.Mock()
        self.entries.read.return_value = {"entry_id": ENTRY}
        self.files = FileService(self.repository, self.entries)

    def test_a_file_is_kept_with_its_entry(self):
        self.repository.add.return_value = {"name": "n.ipynb"}
        self.assertEqual(self.files.add(ENTRY, "dir/n.ipynb", NOTEBOOK), {"name": "n.ipynb"})
        self.repository.add.assert_called_once_with(
            ENTRY, "n.ipynb", "application/x-ipynb+json", NOTEBOOK, AppConfig.MAX_FILES_PER_ENTRY)

    def test_what_is_refused(self):
        for name, data, says in (
            ("a.txt", b"", "empty"),
            ("a.ipynb", b"not json", "not JSON"),
            ("a.ipynb", b'{"nbformat": 4}', "no cells"),
            ("a.bin", b"x" * (AppConfig.MAX_FILE_BYTES + 1), "at most"),
        ):
            with self.assertRaisesRegex(ValueError, says):
                self.files.add(ENTRY, name, data)
        self.repository.add.return_value = None
        with self.assertRaisesRegex(ValueError, "at most 20 files"):
            self.files.add(ENTRY, "a.txt", b"x")
        self.entries.read.side_effect = NotFoundError("There is no such entry.")
        with self.assertRaises(NotFoundError):
            self.files.add(ENTRY, "a.txt", b"x")

    def test_a_bad_or_missing_file_is_not_found(self):
        with self.assertRaises(NotFoundError):
            self.files.get("nope")
        self.repository.get.return_value = None
        with self.assertRaises(NotFoundError):
            self.files.get(FILE)
        self.repository.delete.return_value = False
        with self.assertRaises(NotFoundError):
            self.files.delete(FILE)


class RoutesAndToolTest(unittest.TestCase):
    def setUp(self):
        self.files = mock.Mock()
        server = FastMCP("test")
        FilesHTTPRoutes(server, self.files)
        self.tools = FilesMCPTools(server, self.files)
        self.server = server
        self.client = TestClient(server.streamable_http_app())

    def test_upload_list_and_delete(self):
        self.files.add.return_value = {"file_id": FILE}
        answer = self.client.post(f"/api/entries/{ENTRY}/files?name=c.ipynb", content=NOTEBOOK)
        self.assertEqual((answer.status_code, answer.json()), (201, {"file_id": FILE}))
        self.files.add.assert_called_once_with(ENTRY, "c.ipynb", NOTEBOOK)
        self.files.list.return_value = {"files": []}
        self.assertEqual(self.client.get(f"/api/entries/{ENTRY}/files").json(), {"files": []})
        self.files.add.side_effect = ValueError("That file is empty.")
        self.assertEqual(self.client.post(f"/api/entries/{ENTRY}/files?name=a").status_code, 400)
        self.files.delete.return_value = None
        self.assertEqual(self.client.delete(f"/api/files/{FILE}").json(), {"status": "deleted"})

    def test_a_file_shows_or_downloads_by_its_type(self):
        self.files.get.return_value = {"name": "c.ipynb", "media_type": "application/x-ipynb+json", "data": NOTEBOOK}
        shown = self.client.get(f"/api/files/{FILE}")
        self.assertEqual((shown.content, shown.headers["content-type"]), (NOTEBOOK, "application/x-ipynb+json"))
        self.assertTrue(shown.headers["content-disposition"].startswith('inline; filename="c.ipynb"'))
        self.assertTrue(self.client.get(f"/api/files/{FILE}?download=1").headers["content-disposition"].startswith("attachment"))
        self.files.get.return_value = {"name": "π page.html", "media_type": "text/html", "data": b"<script>"}
        risky = self.client.get(f"/api/files/{FILE}")
        self.assertEqual(risky.headers["content-type"], "application/octet-stream")
        self.assertEqual(risky.headers["content-disposition"],
                         "attachment; filename=\"_ page.html\"; filename*=UTF-8''%CF%80%20page.html")
        self.files.get.side_effect = NotFoundError("There is no such file.")
        self.assertEqual(self.client.get(f"/api/files/{FILE}").status_code, 404)

    def test_the_tool_takes_text_or_base64(self):
        self.files.add.return_value = {"name": "n.py"}
        self.files.list.return_value = {"files": [{"name": "n.py"}]}
        kept = asyncio.run(self.tools.attach_file(ENTRY, "n.py", text="print(1)"))
        self.assertEqual(kept, {"kept": {"name": "n.py"}, "files": [{"name": "n.py"}]})
        asyncio.run(self.tools.attach_file(ENTRY, "b.bin", content_base64=base64.b64encode(b"\x00\x01").decode()))
        self.assertEqual(self.files.add.call_args_list[-1], mock.call(ENTRY, "b.bin", b"\x00\x01"))
        for arguments in ({}, {"text": "a", "content_base64": "YQ=="}, {"content_base64": "!!"}):
            with self.assertRaises(ValueError):
                asyncio.run(self.tools.attach_file(ENTRY, "x", **arguments))
        names = {tool.name for tool in asyncio.run(self.server.list_tools())}
        self.assertTrue({"attach_file", "list_entry_files"} <= names)


if __name__ == "__main__":
    unittest.main()
