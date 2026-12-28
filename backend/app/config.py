from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    APP_NAME: str = "KLU Events Hub"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_PREFIX: str = "/api/v1"
    FRONTEND_URL: str = "http://localhost:5173"
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Security
    SECRET_KEY: str = "dev-only-insecure-secret-key-change-before-production-deployment-klu"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    ACCESS_COOKIE_NAME: str = "klu_access_token"
    AUTH_RATE_LIMIT_REQUESTS: int = 12
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 60

    # Database (PostgreSQL by default)
    DATABASE_URL: str = "postgresql+psycopg://klu_admin:change_me_strong_password@localhost:5432/klu_events_hub"

    # Initial Primary Administrator
    INITIAL_ADMIN_NAME: str = "KLU Primary Administrator"
    INITIAL_ADMIN_EMAIL: str = "admin@klu.ac.in"
    INITIAL_ADMIN_PASSWORD: str = "ChangeMe@2026!"

    # File Storage
    STORAGE_BACKEND: str = "local"  # "local" or "s3"
    UPLOAD_ROOT: str = str(BASE_DIR / "uploads")
    PRIVATE_UPLOAD_ROOT: str = str(BASE_DIR / "private_uploads")
    MAX_IMAGE_SIZE_MB: int = 2
    MAX_VIDEO_SIZE_MB: int = 50

    # Optional S3-compatible object storage
    S3_BUCKET: str = ""
    S3_REGION: str = ""
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_PUBLIC_BASE_URL: str = ""

    # Email / SMTP
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "no-reply@klu.ac.in"
    SMTP_USE_TLS: bool = True
    EMAIL_OUTBOX_DIR: str = str(BASE_DIR / "dev_outbox")
    ACTIVATION_TOKEN_EXPIRE_HOURS: int = 48

    # Seeding
    SEED_SAMPLE_DATA: bool = True

    @property
    def cors_origins(self) -> List[str]:
        origins = [origin.strip().rstrip("/") for origin in self.ALLOWED_ORIGINS.split(",") if origin.strip()]
        frontend = self.FRONTEND_URL.strip().rstrip("/")
        if frontend and frontend not in origins:
            origins.append(frontend)
        return origins

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

