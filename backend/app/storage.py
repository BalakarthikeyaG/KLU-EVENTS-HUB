import logging
import uuid
from pathlib import Path
from typing import Optional, Tuple

from app.config import settings

logger = logging.getLogger(__name__)


class StorageService:
    """Stores public media (posters, logos, videos) and private media (student ID cards).

    Supports:
    - local: stores files on disk (default, zero external setup required)
    - s3: stores files in any S3-compatible bucket (AWS S3, MinIO, Cloudflare R2)
    """

    def __init__(self) -> None:
        self.backend = settings.STORAGE_BACKEND.lower().strip()
        self.public_root = Path(settings.UPLOAD_ROOT).resolve()
        self.private_root = Path(settings.PRIVATE_UPLOAD_ROOT).resolve()

        self.public_root.mkdir(parents=True, exist_ok=True)
        for sub in ("posters", "logos", "videos"):
            (self.public_root / sub).mkdir(parents=True, exist_ok=True)
        self.private_root.mkdir(parents=True, exist_ok=True)
        (self.private_root / "id_cards").mkdir(parents=True, exist_ok=True)

        self._s3_client = None
        if self.backend == "s3":
            import boto3

            self._s3_client = boto3.client(
                "s3",
                region_name=settings.S3_REGION or None,
                endpoint_url=settings.S3_ENDPOINT_URL or None,
                aws_access_key_id=settings.S3_ACCESS_KEY_ID or None,
                aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY or None,
            )

    def _safe_local_path(self, root: Path, storage_key: str) -> Path:
        target = (root / storage_key).resolve()
        if not str(target).startswith(str(root)):
            raise ValueError("Invalid storage key path traversal attempt.")
        return target

    def save_bytes(
        self,
        data: bytes,
        folder: str,
        extension: str,
        mime_type: str,
        private: bool = False,
    ) -> Tuple[str, Optional[str]]:
        """Returns (storage_key, public_url_or_None)."""
        clean_ext = extension if extension.startswith(".") else f".{extension}"
        key = f"{folder}/{uuid.uuid4().hex}{clean_ext}"

        if self.backend == "s3" and self._s3_client:
            prefix = "private/" if private else "public/"
            s3_key = f"{prefix}{key}"
            self._s3_client.put_object(
                Bucket=settings.S3_BUCKET,
                Key=s3_key,
                Body=data,
                ContentType=mime_type,
            )
            if private:
                return s3_key, None
            base = settings.S3_PUBLIC_BASE_URL.rstrip("/")
            if base:
                return s3_key, f"{base}/{s3_key}"
            return s3_key, f"https://{settings.S3_BUCKET}.s3.amazonaws.com/{s3_key}"

        root = self.private_root if private else self.public_root
        dest = self._safe_local_path(root, key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)

        public_url = None if private else f"/uploads/{key}"
        return key, public_url

    def read_private_bytes(self, storage_key: str) -> bytes:
        if self.backend == "s3" and self._s3_client:
            obj = self._s3_client.get_object(Bucket=settings.S3_BUCKET, Key=storage_key)
            return obj["Body"].read()
        path = self._safe_local_path(self.private_root, storage_key)
        return path.read_bytes()

    def delete(self, storage_key: Optional[str], private: bool = False) -> None:
        if not storage_key:
            return
        try:
            if self.backend == "s3" and self._s3_client:
                self._s3_client.delete_object(Bucket=settings.S3_BUCKET, Key=storage_key)
                return
            root = self.private_root if private else self.public_root
            path = self._safe_local_path(root, storage_key)
            if path.exists() and path.is_file():
                path.unlink()
        except Exception as exc:
            logger.warning("Failed to delete storage key %s: %s", storage_key, exc)


storage = StorageService()

