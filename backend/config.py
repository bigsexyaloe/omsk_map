import os
from pathlib import Path


def _required_env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise RuntimeError(f"Environment variable {name} is required")
    return value


PG_HOST = os.environ.get("PG_HOST", "127.0.0.1")
PG_PORT = os.environ.get("PG_PORT", "5432")
PG_USER = os.environ.get("PG_USER", "app_user")
PG_PASSWORD = _required_env("PG_PASSWORD")
PG_DB = os.environ.get("PG_DB", "omsk_map")
ADD_PASSWORD = _required_env("ADD_PASSWORD")

UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "/app/data/uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "16"))

_cors_origins = os.environ.get("CORS_ORIGINS", "*").strip()
CORS_ORIGINS = (
    ["*"]
    if _cors_origins == "*"
    else [origin.strip() for origin in _cors_origins.split(",") if origin.strip()]
)
