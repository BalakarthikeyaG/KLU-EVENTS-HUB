import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.routers import admin, auth, club_applications, club_head, events, public, videos
from app.seed import seed_database

logging.basicConfig(
    level=logging.INFO if not settings.DEBUG else logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure schema exists in dev/first-run environments; in production run `alembic upgrade head`.
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    except Exception as exc:
        logger.exception("Database seeding encountered an error: %s", exc)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "REST API for KLU Events Hub — Kalasalingam Academy of Research and Education. "
        "Role-based platform for Students, Club Heads, and Administrators."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if settings.is_production:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


# Serve PUBLIC uploads only (posters, logos, videos).
# Private uploads (student ID cards) are NEVER mounted here.
upload_root = Path(settings.UPLOAD_ROOT).resolve()
upload_root.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(upload_root)), name="uploads")

# Register API routers
prefix = settings.API_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(public.router, prefix=prefix)
app.include_router(club_applications.router, prefix=prefix)
app.include_router(club_head.router, prefix=prefix)
app.include_router(events.router, prefix=prefix)
app.include_router(videos.router, prefix=prefix)
app.include_router(admin.router, prefix=prefix)


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.ENVIRONMENT,
        "database_dialect": engine.dialect.name,
        "storage_backend": settings.STORAGE_BACKEND,
    }

