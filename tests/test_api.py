import json

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)
AUTH = ("admin", "test-admin-password")


class FakeCursor:
    def __init__(self, conn):
        self.conn = conn

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, sql, params=None):
        self.conn.executed.append(sql)

    def fetchone(self):
        if self.conn.rows:
            return self.conn.rows.pop(0)
        return self.conn.fetchone_value


class FakeConn:
    def __init__(self, rows=None, fetchone_value=None):
        self.rows = list(rows or [])
        self.fetchone_value = fetchone_value
        self.executed = []
        self.committed = False

    def cursor(self, **kwargs):
        return FakeCursor(self)

    def commit(self):
        self.committed = True

    def close(self):
        pass


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_places_merges_legacy_and_db(monkeypatch):
    new_place = {
        "id": 8,
        "title": "New",
        "coordinates": [54.9, 73.3],
        "images": [],
        "source": "new",
    }
    monkeypatch.setattr(main, "load_new_places", lambda: [new_place])
    r = client.get("/api/places")
    assert r.status_code == 200
    data = r.json()
    legacy = main.load_places_json()
    assert len(legacy) == 7
    assert len(data) == len(legacy) + 1
    assert any(item.get("source") == "new" for item in data)


def test_places_new_requires_password(monkeypatch):
    monkeypatch.setattr(main, "load_new_places", lambda: [])
    assert client.get("/api/places/new").status_code == 401
    assert client.get("/api/places/new", auth=("admin", "wrong")).status_code == 401
    r = client.get("/api/places/new", auth=AUTH)
    assert r.status_code == 200
    assert r.json() == []


def test_add_place_requires_password():
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
    )
    assert r.status_code == 401


def test_add_place_with_auth(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "UPLOAD_DIR", str(tmp_path))
    conn = FakeConn(fetchone_value=(42,))
    monkeypatch.setattr(main, "get_conn", lambda: conn)
    r = client.post(
        "/api/places",
        data={
            "title": "New place",
            "description": "desc",
            "latitude": "54.9",
            "longitude": "73.3",
        },
        files={"files": ("photo.jpg", b"fake-image", "image/jpeg")},
        auth=AUTH,
    )
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == 42
    assert body["status"] == "created"
    assert body["images"][0]["src"].startswith("/uploads/")
    assert conn.committed
    uploaded = list(tmp_path.iterdir())
    assert len(uploaded) == 1
    assert uploaded[0].read_bytes() == b"fake-image"


def test_delete_place_requires_auth():
    r = client.delete("/api/places/8")
    assert r.status_code == 401


def test_delete_place_success(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "UPLOAD_DIR", str(tmp_path))
    photo = tmp_path / "x.jpg"
    photo.write_bytes(b"x")
    rows = [{"images": json.dumps([{"src": "/uploads/x.jpg"}])}, (8,)]
    conn = FakeConn(rows=rows)
    monkeypatch.setattr(main, "get_conn", lambda: conn)
    r = client.delete("/api/places/8", auth=AUTH)
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == 8
    assert body["status"] == "deleted"
    assert body["files_removed"] == 1
    assert not photo.exists()
