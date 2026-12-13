"""Notes: what the editor's HTML is cleaned to, the service's checks, and the REST routes."""

import unittest
from unittest import mock

from mcp.server.fastmcp import FastMCP
from starlette.testclient import TestClient

from app.services.application import NotFoundError
from app.services.notes import MAX_TITLE, NoteService, clean, plain_text
from app.transport.notes import NotesHTTPRoutes

ID = "0b7c1f0e-1111-4222-8333-944445555666"


class CleaningTest(unittest.TestCase):
    def test_formatting_stays_and_scripts_go(self):
        html = ('<h2 style="x">Plan</h2><p onclick="steal()"><strong>Bold</strong> <em>it</em> <u>u</u></p>'
                '<script>alert(1)</script><ul><li>one</li></ul><a href="javascript:alert(1)">bad</a>'
                '<a href="https://example.com">good</a><img src=x onerror=alert(1)>')
        cleaned = clean(html)
        self.assertIn("<h2>Plan</h2>", cleaned)
        self.assertIn("<strong>Bold</strong> <em>it</em> <u>u</u>", cleaned)
        self.assertIn("<ul><li>one</li></ul>", cleaned)
        self.assertIn('href="https://example.com"', cleaned)
        for gone in ("script", "onclick", "style", "javascript", "<img", "onerror"):
            self.assertNotIn(gone, cleaned)

    def test_plain_text_keeps_one_line_per_block(self):
        self.assertEqual(plain_text("<h1>Title</h1><p>A &amp; B&nbsp;here</p><ul><li>x &lt; y</li></ul>"),
                         "Title\nA & B here\nx < y")
        self.assertEqual(plain_text("Shopping<div><ul><li>beakers</li><li>pipettes</li></ul><div><b>Bold</b></div></div>"),
                         "Shopping\nbeakers\npipettes\nBold")


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.repository = mock.Mock()
        self.notes = NoteService(self.repository)

    def test_a_new_note_is_cleaned_before_it_is_kept(self):
        self.notes.create({"title": "  Shopping   list ", "content": "<p>milk<script>x</script></p>"})
        self.repository.add.assert_called_once_with(
            {"title": "Shopping list", "content": "<p>milk</p>", "plain": "milk", "pinned": False})

    def test_checks(self):
        with self.assertRaises(ValueError):
            self.notes.create({"title": "t" * (MAX_TITLE + 1)})
        with self.assertRaises(ValueError):
            self.notes.create({"content": "<p>" + "x" * 200_001 + "</p>"})
        for call in (lambda: self.notes.read("nope"), lambda: self.notes.delete("nope")):
            with self.assertRaises(NotFoundError):
                call()

    def test_changes_reads_and_deletes(self):
        self.repository.update.return_value = {"note_id": ID}
        self.notes.update(ID, {"pinned": 1})
        self.repository.update.assert_called_once_with(ID, {"pinned": True})
        self.repository.get.return_value = {"note_id": ID}
        self.assertEqual(self.notes.update(ID, {}), {"note_id": ID})
        self.repository.update.return_value = None
        with self.assertRaises(NotFoundError):
            self.notes.update(ID, {"title": "x"})
        self.repository.get.return_value = None
        with self.assertRaises(NotFoundError):
            self.notes.read(ID)
        self.repository.delete.return_value = False
        with self.assertRaises(NotFoundError):
            self.notes.delete(ID)
        self.repository.list.return_value = []
        self.assertEqual(self.notes.list("  milk   bread "), {"notes": []})
        self.repository.list.assert_called_once_with("milk bread")


class RoutesTest(unittest.TestCase):
    def setUp(self):
        self.notes = mock.Mock()
        server = FastMCP("test")
        NotesHTTPRoutes(server, self.notes)
        self.client = TestClient(server.streamable_http_app())

    def test_listing_and_creating(self):
        self.notes.list.return_value = {"notes": []}
        self.assertEqual(self.client.get("/api/notes?q=milk").json(), {"notes": []})
        self.notes.list.assert_called_once_with("milk")
        self.notes.create.return_value = {"note_id": ID}
        created = self.client.post("/api/notes", json={"title": "T", "other": 1})
        self.assertEqual((created.status_code, created.json()), (201, {"note_id": ID}))
        self.notes.create.assert_called_once_with({"title": "T"})
        self.assertEqual(self.client.post("/api/notes", json={"pinned": "yes"}).status_code, 400)
        self.assertEqual(self.client.post("/api/notes", content=b"{").status_code, 400)

    def test_one_note(self):
        path = f"/api/notes/{ID}"
        self.notes.read.return_value = {"title": "T"}
        self.assertEqual(self.client.get(path).json(), {"title": "T"})
        self.notes.update.return_value = {"title": "N"}
        self.client.put(path, json={"title": "N", "content": "<p>x</p>"})
        self.notes.update.assert_called_once_with(ID, {"title": "N", "content": "<p>x</p>"})
        self.assertEqual(self.client.put(path, json=["x"]).status_code, 400)
        self.notes.update.side_effect = ValueError("too long")
        self.assertEqual(self.client.put(path, json={"title": "x"}).json(), {"error": "too long"})
        self.notes.delete.return_value = None
        self.assertEqual(self.client.delete(path).json(), {"status": "deleted"})
        self.notes.read.side_effect = NotFoundError("gone")
        self.assertEqual(self.client.get(path).status_code, 404)
