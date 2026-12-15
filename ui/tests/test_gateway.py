import unittest

import httpx
from starlette.testclient import TestClient

from config import SSOConfig, UIConfig
from gateway import UIGateway

ID = "0b7c1f0e-1111-4222-8333-944445555666"


class GatewayTest(unittest.TestCase):
    def setUp(self):
        self.seen = []

        def backend(request):
            self.seen.append(request)
            return httpx.Response(200, json={"ok": True})

        def sso(request):
            user = {"email": "a@b.c", "email_verified": True, "user_id": "owner", "hidden_apps": []}
            if request.headers["X-Luna-Session"] == "hidden":
                user["hidden_apps"] = ["scientia"]
            return httpx.Response(200, json=user)

        config = UIConfig("http://backend", "t" * 40, frozenset(), SSOConfig("http://sso"))
        self.client = TestClient(
            UIGateway(config, httpx.MockTransport(backend), httpx.MockTransport(sso)).application())

    def test_nothing_without_signing_in(self):
        self.assertEqual(self.client.get("/api/entries").status_code, 401)
        self.client.cookies.set("luna_sso", "hidden")
        self.assertEqual(self.client.get("/api/entries").status_code, 403)
        self.assertEqual(self.seen, [])

    def test_only_the_pages_routes_are_forwarded_as_the_person(self):
        self.client.cookies.set("luna_sso", "session")
        self.assertEqual(self.client.put(f"/api/entries/{ID}", json={"title": "x"}).status_code, 200)
        self.assertEqual(self.seen[0].headers["x-luna-user"], "owner")
        self.assertEqual(self.client.delete("/api/users/someone").status_code, 404)
        self.assertEqual(self.client.post("/api/entries", json={}).status_code, 404)
        self.assertEqual(len(self.seen), 1)

    def test_notes_are_forwarded(self):
        self.client.cookies.set("luna_sso", "session")
        for method, path in (("get", "/api/notes"), ("post", "/api/notes"), ("get", f"/api/notes/{ID}"),
                             ("put", f"/api/notes/{ID}"), ("delete", f"/api/notes/{ID}")):
            extra = {"json": {}} if method in ("post", "put") else {}
            self.assertEqual(getattr(self.client, method)(path, **extra).status_code, 200, path)
        self.assertEqual(self.client.put("/api/notes", json={}).status_code, 404)
        self.assertEqual(self.client.get("/api/notes/../users").status_code, 404)
        self.assertEqual(len(self.seen), 5)

    def test_files_are_forwarded_and_may_be_larger(self):
        self.client.cookies.set("luna_sso", "session")
        for method, path in (("get", f"/api/entries/{ID}/files"), ("post", f"/api/entries/{ID}/files"),
                             ("get", f"/api/files/{ID}"), ("delete", f"/api/files/{ID}")):
            self.assertEqual(getattr(self.client, method)(path).status_code, 200, path)
        self.assertEqual(self.client.put(f"/api/files/{ID}").status_code, 404)
        self.assertEqual(len(self.seen), 4)
        # An upload may be larger than other requests, up to the backend's limit for a file.
        big = b"x" * (UIConfig.MAX_REQUEST_BYTES + 1)
        self.assertEqual(self.client.post(f"/api/entries/{ID}/files?name=a.bin", content=big).status_code, 200)
        self.assertEqual(self.client.put(f"/api/entries/{ID}", content=big).status_code, 413)
        self.assertEqual(self.client.post(f"/api/entries/{ID}/files", content=b"x" * (UIConfig.MAX_FILE_BYTES + 1)).status_code, 413)

