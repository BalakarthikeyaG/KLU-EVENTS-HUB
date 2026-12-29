"""Idempotent database seed script for roles, site settings, initial admin, and optional dev sample data."""
import logging
from datetime import date, time, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Administrator,
    Club,
    ClubHead,
    Event,
    EventGroup,
    ModerationStatus,
    Role,
    RoleName,
    SiteSetting,
    User,
)
from app.permissions import ALL_ADMIN_PERMISSIONS
from app.security import hash_password, verify_password
from app.validators import slugify

logger = logging.getLogger(__name__)

DEFAULT_SITE_SETTINGS = {
    "site_name": ("KLU Events Hub", "Platform display name"),
    "university_name": (
        "Kalasalingam Academy of Research and Education",
        "Institution display name",
    ),
    "hero_tagline": (
        "Discover campus hackathons, workshops, cultural nights, and technical summits across every KLU club.",
        "Subtitle displayed on landing and student pages",
    ),
    "announcement_banner": (
        "Welcome to the centralized KLU Events Hub — explore approved events for Groups 1, 2, and 3.",
        "Optional top announcement text (leave blank to hide)",
    ),
    "contact_email": ("events@klu.ac.in", "Official platform contact email"),
    "club_registration_open": ("true", "Allow new clubs to submit registration applications"),
    "max_poster_size_mb": (str(settings.MAX_IMAGE_SIZE_MB), "Maximum poster/logo/ID photo size in MB"),
    "max_video_size_mb": (str(settings.MAX_VIDEO_SIZE_MB), "Maximum event video size in MB"),
}


def seed_database(db: Session) -> None:
    # 1. Roles
    role_map = {}
    for role_name, desc in [
        (RoleName.STUDENT.value, "University student browsing published events"),
        (RoleName.CLUB_HEAD.value, "Approved club coordinator managing club events and media"),
        (RoleName.ADMIN.value, "Platform administrator with moderation and configuration control"),
    ]:
        role = db.query(Role).filter(Role.name == role_name).first()
        if not role:
            role = Role(name=role_name, description=desc)
            db.add(role)
            db.flush()
        role_map[role_name] = role

    # 2. Site Settings
    for key, (val, desc) in DEFAULT_SITE_SETTINGS.items():
        if not db.query(SiteSetting).filter(SiteSetting.key == key).first():
            db.add(SiteSetting(key=key, value=val, description=desc))

    # 3. Initial Primary Administrator (configured via env vars)
    admin_email = settings.INITIAL_ADMIN_EMAIL.strip().lower()
    primary_admin = db.query(Administrator).filter(Administrator.is_super_admin.is_(True)).first()
    if primary_admin and primary_admin.user:
        admin_user = primary_admin.user
        changed = False
        if admin_user.email != admin_email and not db.query(User).filter(User.email == admin_email).first():
            admin_user.email = admin_email
            changed = True
        if admin_user.full_name != settings.INITIAL_ADMIN_NAME:
            admin_user.full_name = settings.INITIAL_ADMIN_NAME
            changed = True
        if not verify_password(settings.INITIAL_ADMIN_PASSWORD, admin_user.password_hash):
            admin_user.password_hash = hash_password(settings.INITIAL_ADMIN_PASSWORD)
            admin_user.token_version += 1
            changed = True
        admin_user.is_active = True
        admin_user.is_activated = True
        admin_user.is_suspended = False
        if changed:
            logger.info("Synced primary admin account from env: %s", admin_user.email)
    else:
        existing_admin = db.query(User).filter(User.email == admin_email).first()
        if not existing_admin:
            admin_user = User(
                role_id=role_map[RoleName.ADMIN.value].id,
                full_name=settings.INITIAL_ADMIN_NAME,
                email=admin_email,
                password_hash=hash_password(settings.INITIAL_ADMIN_PASSWORD),
                is_active=True,
                is_activated=True,
                is_suspended=False,
            )
            db.add(admin_user)
            db.flush()
            db.add(
                Administrator(
                    user_id=admin_user.id,
                    is_super_admin=True,
                    permissions=list(ALL_ADMIN_PERMISSIONS),
                    title="Primary Administrator",
                )
            )
            logger.info("Seeded initial primary admin account: %s", admin_email)

    db.commit()

