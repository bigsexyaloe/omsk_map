import os
import tempfile

os.environ.setdefault("PG_PASSWORD", "test-pg-password")
os.environ.setdefault("ADD_PASSWORD", "test-admin-password")
os.environ.setdefault("UPLOAD_DIR", tempfile.mkdtemp(prefix="omsk-map-uploads-"))
