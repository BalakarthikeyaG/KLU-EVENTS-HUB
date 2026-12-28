import io
import re
from typing import Iterable, List
from urllib.parse import urlparse

from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}

ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm"}
ALLOWED_VIDEO_MIMES = {"video/mp4", "video/webm"}

ALLOWED_GROUPS = {"Group 1", "Group 2", "Group 3"}


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned or "club"


def validate_http_url(url: str, field_name: str = "URL", required: bool = True) -> str:
    value = (url or "").strip()
    if not value:
        if required:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{field_name} is required.",
            )
        return ""
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_name} must be a valid http:// or https:// link.",
        )
    if any(ch in value for ch in [" ", "<", ">", '"', "'"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_name} contains invalid characters.",
        )
    return value


def validate_password_strength(password: str) -> None:
    if len(password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters long.",
        )
    if not re.search(r"[A-Z]", password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must include at least one uppercase letter.",
        )
    if not re.search(r"[a-z]", password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must include at least one lowercase letter.",
        )
    if not re.search(r"\d", password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must include at least one number.",
        )


def validate_groups(groups: Iterable[str]) -> List[str]:
    normalized = []
    for g in groups:
        item = g.strip()
        if item in ALLOWED_GROUPS and item not in normalized:
            normalized.append(item)
    if not normalized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select at least one eligible student group (Group 1, Group 2, or Group 3).",
        )
    return normalized


async def read_and_validate_image(
    upload: UploadFile,
    max_mb: int = 2,
    field_label: str = "Image",
) -> tuple[bytes, str, str]:
    """Reads and validates uploaded image by extension, MIME, size, and actual decoded bytes.

    Returns (data_bytes, safe_extension, normalized_mime_type).
    """
    filename = (upload.filename or "").strip()
    ext = ""
    if "." in filename:
        ext = "." + filename.rsplit(".", 1)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} must be JPG, JPEG, PNG, or WebP.",
        )

    content_type = (upload.content_type or "").lower()
    if content_type and content_type not in ALLOWED_IMAGE_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported {field_label.lower()} type ({content_type}). Allowed: JPG, JPEG, PNG, WebP.",
        )

    max_bytes = max_mb * 1024 * 1024
    data = await upload.read(max_bytes + 1)
    if len(data) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} file is empty.",
        )
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"{field_label} exceeds the {max_mb} MB limit. Please upload a smaller image.",
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, OSError, Exception):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} is not a valid or readable image file.",
        )

    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{field_label} format ({fmt}) is not allowed. Use JPG, PNG, or WebP.",
        )

    format_to_ext_mime = {
        "JPEG": (".jpg", "image/jpeg"),
        "PNG": (".png", "image/png"),
        "WEBP": (".webp", "image/webp"),
    }
    safe_ext, mime = format_to_ext_mime[fmt]
    return data, safe_ext, mime


async def read_and_validate_video(
    upload: UploadFile,
    max_mb: int = 50,
) -> tuple[bytes, str, str]:
    filename = (upload.filename or "").strip()
    ext = ""
    if "." in filename:
        ext = "." + filename.rsplit(".", 1)[1].lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Video must be in MP4 or WebM format.",
        )

    content_type = (upload.content_type or "").lower()
    if content_type and content_type not in ALLOWED_VIDEO_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported video MIME type ({content_type}). Allowed: MP4, WebM.",
        )

    max_bytes = max_mb * 1024 * 1024
    chunks = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Video exceeds the maximum allowed size of {max_mb} MB.",
            )
        chunks.append(chunk)

    data = b"".join(chunks)
    if total == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded video file is empty.",
        )

    # Basic container magic signature verification
    is_mp4 = len(data) >= 12 and data[4:8] == b"ftyp"
    is_webm = len(data) >= 4 and data[:4] == b"\x1a\x45\xdf\xa3"
    if ext == ".mp4" and not is_mp4:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid MP4 video.",
        )
    if ext == ".webm" and not is_webm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content does not match a valid WebM video.",
        )

    mime = "video/mp4" if ext == ".mp4" else "video/webm"
    return data, ext, mime

