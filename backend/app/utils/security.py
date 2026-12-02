"""Upload validation and safe path resolution (extension, size, content, traversal)."""
from __future__ import annotations

import uuid
from pathlib import Path

from flask import current_app
from PIL import Image as PILImage
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename


class UploadError(ValueError):
    pass


def validate_upload(f: FileStorage) -> tuple[str, str]:
    """Return (clean original filename, extension) or raise UploadError."""
    name = secure_filename(f.filename or "")
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if not name or ext not in current_app.config["ALLOWED_EXTENSIONS"]:
        raise UploadError(f"Invalid or missing file extension (allowed: {sorted(current_app.config['ALLOWED_EXTENSIONS'])})")
    f.stream.seek(0, 2)
    size = f.stream.tell()
    f.stream.seek(0)
    if size == 0:
        raise UploadError("Empty file")
    if size > current_app.config["MAX_UPLOAD_MB"] * 1024 * 1024:
        raise UploadError(f"File larger than {current_app.config['MAX_UPLOAD_MB']} MB")
    PILImage.MAX_IMAGE_PIXELS = current_app.config["MAX_IMAGE_PIXELS"]
    try:
        with PILImage.open(f.stream) as im:
            im.verify()
    except Exception as exc:  # noqa: BLE001
        raise UploadError("File is not a valid image") from exc
    finally:
        f.stream.seek(0)
    return name, ext


def storage_name(ext: str) -> str:
    return f"{uuid.uuid4().hex}.{ext}"


def safe_join(root: Path, relative: str) -> Path:
    """Resolve ``relative`` under ``root``; raise if it escapes (path traversal)."""
    root = Path(root).resolve()
    p = (root / relative).resolve()
    if root != p and root not in p.parents:
        raise PermissionError("Path escapes storage root")
    return p
