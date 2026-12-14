import pytest
from fastapi.testclient import TestClient

import config
import db
import main
import places

client = TestClient(main.app)
AUTH = ("admin", "test-admin-password")


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_places_merges_legacy_and_db(monkeypatch):
    new_place = {
        "id": 1000,
        "title": "New",
        "coordinates": [54.9, 73.3],
        "images": [],
        "source": "new",
    }
    monkeypatch.setattr(db, "load_new_places", lambda: [new_place])
    r = client.get("/api/places")
    assert r.status_code == 200
    data = r.json()
    legacy = places.load_places_json()
    assert len(legacy) == 7
    assert len(data) == len(legacy) + 1
    assert any(item.get("source") == "new" for item in data)


def test_places_new_requires_password(monkeypatch):
    monkeypatch.setattr(db, "load_new_places", lambda: [])
    assert client.get("/api/places/new").status_code == 401
    assert client.get("/api/places/new", auth=("admin", "wrong")).status_code == 401
    r = client.get("/api/places/new", auth=AUTH)
    assert r.status_code == 200
    assert r.json() == []


def test_get_place_not_found(monkeypatch):
    monkeypatch.setattr(db, "load_new_places", lambda: [])
    r = client.get("/api/places/9999")
    assert r.status_code == 404


def test_add_place_requires_password():
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
    )
    assert r.status_code == 401


def test_add_place_with_auth(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(db, "insert_place", lambda *args, **kwargs: 42)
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
    uploaded = list(tmp_path.iterdir())
    assert len(uploaded) == 1
    assert uploaded[0].suffix == ".jpg"
    assert uploaded[0].read_bytes() == b"fake-image"


def test_add_place_rejects_bad_extension(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    called = {"insert": False}

    def insert_place(*args, **kwargs):
        called["insert"] = True
        return 1

    monkeypatch.setattr(db, "insert_place", insert_place)
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
        files={"files": ("evil.txt", b"x", "text/plain")},
        auth=AUTH,
    )
    assert r.status_code == 400
    assert list(tmp_path.iterdir()) == []
    assert called["insert"] is False


def test_add_place_rejects_bad_content_type(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(db, "insert_place", lambda *args, **kwargs: 1)
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
        files={"files": ("photo.jpg", b"x", "text/plain")},
        auth=AUTH,
    )
    assert r.status_code == 400
    assert list(tmp_path.iterdir()) == []


def test_add_place_rejects_too_large(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(config, "MAX_UPLOAD_MB", 0)
    monkeypatch.setattr(db, "insert_place", lambda *args, **kwargs: 1)
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
        files={"files": ("photo.jpg", b"x", "image/jpeg")},
        auth=AUTH,
    )
    assert r.status_code == 413
    assert list(tmp_path.iterdir()) == []


def test_add_place_sanitizes_filename(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(db, "insert_place", lambda *args, **kwargs: 7)
    r = client.post(
        "/api/places",
        data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
        files={"files": ("../../evil.jpg", b"x", "image/jpeg")},
        auth=AUTH,
    )
    assert r.status_code == 200
    src = r.json()["images"][0]["src"]
    name = src.rsplit("/", 1)[-1]
    assert name.endswith(".jpg")
    assert ".." not in name and "evil" not in name and "/" not in name
    assert (tmp_path / name).is_file()
    assert len(list(tmp_path.iterdir())) == 1


def test_add_place_cleans_upload_on_db_error(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)

    def boom(*args, **kwargs):
        raise RuntimeError("db down")

    monkeypatch.setattr(db, "insert_place", boom)
    with pytest.raises(RuntimeError):
        client.post(
            "/api/places",
            data={"title": "x", "latitude": "54.9", "longitude": "73.3"},
            files={"files": ("photo.jpg", b"x", "image/jpeg")},
            auth=AUTH,
        )
    assert list(tmp_path.iterdir()) == []


def test_delete_place_requires_auth():
    r = client.delete("/api/places/1000")
    assert r.status_code == 401


def test_delete_place_not_found(monkeypatch):
    monkeypatch.setattr(db, "get_place_images", lambda place_id: None)
    r = client.delete("/api/places/9999", auth=AUTH)
    assert r.status_code == 404


def test_delete_place_success(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
    photo = tmp_path / "x.jpg"
    photo.write_bytes(b"x")
    monkeypatch.setattr(
        db,
        "get_place_images",
        lambda place_id: [{"src": "/uploads/x.jpg", "description": ""}],
    )
    monkeypatch.setattr(db, "delete_place", lambda place_id: None)
    r = client.delete("/api/places/1000", auth=AUTH)
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == 1000
    assert body["status"] == "deleted"
    assert body["files_removed"] == 1
    assert not photo.exists()
