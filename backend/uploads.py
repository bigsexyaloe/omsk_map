import secrets
from pathlib import Path

from fastapi import HTTPException, UploadFile

import config

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
CHUNK_SIZE = 1024 * 1024


def _upload_dir() -> Path:
    path = Path(config.UPLOAD_DIR)
    path.mkdir(parents=True, exist_ok=True)
    return path


def _safe_original_name(filename: str | None) -> str:
    raw = (filename or "").replace("\\", "/")
    return raw.rsplit("/", 1)[-1].strip()


def save_upload(file: UploadFile) -> dict:
    original = _safe_original_name(file.filename)
    ext = Path(original).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, detail="Unsupported file extension")

    content_type = (file.content_type or "").lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(400, detail="Unsupported content type")

    safe_name = f"{secrets.token_hex(8)}{ext}"
    dest = _upload_dir() / safe_name
    max_bytes = config.MAX_UPLOAD_MB * 1024 * 1024
    size = 0
    try:
        with open(dest, "wb") as out:
            while True:
                chunk = file.file.read(CHUNK_SIZE)
                if not chunk:
                    break
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(
                        413,
                        detail=f"File too large (max {config.MAX_UPLOAD_MB} MB)",
                    )
                out.write(chunk)
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    return {"src": f"/uploads/{safe_name}", "description": ""}


def remove_upload(src: str) -> bool:
    if not src.startswith("/uploads/"):
        return False
    name = src.rsplit("/", 1)[-1]
    if not name or "/" in name or "\\" in name or name in (".", ".."):
        return False
    path = _upload_dir() / name
    if not path.is_file():
        return False
    path.unlink()
    return True
