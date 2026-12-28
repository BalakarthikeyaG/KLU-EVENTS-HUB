import enum
from datetime import date, datetime, time, timezone
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RoleName(str, enum.Enum):
    STUDENT = "student"
    CLUB_HEAD = "club_head"
    ADMIN = "admin"


class ModerationStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    REMOVED = "removed"


class StudentGroup(str, enum.Enum):
    GROUP_1 = "Group 1"
    GROUP_2 = "Group 2"
    GROUP_3 = "Group 3"


class TokenPurpose(str, enum.Enum):
    ACCOUNT_ACTIVATION = "account_activation"
    PASSWORD_RESET = "password_reset"


class MediaKind(str, enum.Enum):
    POSTER = "poster"
    LOGO = "logo"
    ID_CARD = "id_card"
    GALLERY = "gallery"
    VIDEO = "video"


# 1. roles
class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(40), unique=True, nullable=False, index=True)
    description = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    users = relationship("User", back_populates="role")


# 2. users
class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    role_id = Column(Integer, ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(30), nullable=True)
    password_hash = Column(String(255), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    is_activated = Column(Boolean, nullable=False, default=False)
    is_suspended = Column(Boolean, nullable=False, default=False)
    token_version = Column(Integer, nullable=False, default=0)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    role = relationship("Role", back_populates="users")
    club_head_profile = relationship("ClubHead", back_populates="user", uselist=False, cascade="all, delete-orphan")
    admin_profile = relationship("Administrator", back_populates="user", uselist=False, cascade="all, delete-orphan")
    account_tokens = relationship("AccountToken", back_populates="user", cascade="all, delete-orphan")
    activity_logs = relationship("ActivityLog", back_populates="actor")


# 3. clubs
class Club(Base):
    __tablename__ = "clubs"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False, index=True)
    slug = Column(String(140), unique=True, nullable=False, index=True)
    description = Column(Text, nullable=False, default="")
    logo_url = Column(String(500), nullable=True)
    logo_storage_key = Column(String(500), nullable=True)
    contact_email = Column(String(255), nullable=True)
    category = Column(String(80), nullable=True, default="Technical")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    club_heads = relationship("ClubHead", back_populates="club")
    events = relationship("Event", back_populates="club", cascade="all, delete-orphan")
    videos = relationship("Video", back_populates="club", cascade="all, delete-orphan")


# 4. club_head_applications
class ClubHeadApplication(Base):
    __tablename__ = "club_head_applications"

    id = Column(Integer, primary_key=True, index=True)
    club_name = Column(String(120), nullable=False, index=True)
    applicant_name = Column(String(120), nullable=False)
    register_number = Column(String(60), nullable=False, index=True)
    email = Column(String(255), nullable=False, index=True)
    phone = Column(String(30), nullable=False)
    club_description = Column(Text, nullable=False)
    club_logo_url = Column(String(500), nullable=True)
    club_logo_storage_key = Column(String(500), nullable=True)
    # Stored in private storage ONLY — never exposed via public static URL
    id_card_storage_key = Column(String(500), nullable=False)
    id_card_original_name = Column(String(255), nullable=False, default="id_card")
    id_card_mime_type = Column(String(100), nullable=False, default="image/jpeg")

    status = Column(
        Enum(ModerationStatus, name="application_status_enum", native_enum=False),
        nullable=False,
        default=ModerationStatus.PENDING,
        index=True,
    )
    review_note = Column(Text, nullable=True)
    reviewed_by_admin_id = Column(Integer, ForeignKey("administrators.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_club_id = Column(Integer, ForeignKey("clubs.id", ondelete="SET NULL"), nullable=True)
    created_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    reviewed_by = relationship("Administrator")

    __table_args__ = (
        Index("ix_applications_status_submitted", "status", "submitted_at"),
    )


# 5. club_heads
class ClubHead(Base):
    __tablename__ = "club_heads"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    club_id = Column(Integer, ForeignKey("clubs.id", ondelete="CASCADE"), nullable=False, index=True)
    register_number = Column(String(60), nullable=True, index=True)
    designation = Column(String(80), nullable=False, default="Club Head")
    is_primary = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    user = relationship("User", back_populates="club_head_profile")
    club = relationship("Club", back_populates="club_heads")


# 6. administrators
class Administrator(Base):
    __tablename__ = "administrators"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    is_super_admin = Column(Boolean, nullable=False, default=False)
    # List of permission strings e.g. ["manage_clubs", "manage_events", ...]
    permissions = Column(JSON, nullable=False, default=list)
    title = Column(String(100), nullable=False, default="Platform Administrator")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    user = relationship("User", back_populates="admin_profile")


# 7. events
class Event(Base):
    __tablename__ = "events"

    id = Column(Integer, primary_key=True, index=True)
    club_id = Column(Integer, ForeignKey("clubs.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(180), nullable=False, index=True)
    description = Column(Text, nullable=False)
    poster_url = Column(String(500), nullable=True)
    poster_storage_key = Column(String(500), nullable=True)
    cost = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    event_date = Column(Date, nullable=False, index=True)
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    venue = Column(String(200), nullable=False)
    whatsapp_link = Column(String(500), nullable=False)
    registration_link = Column(String(500), nullable=False)

    status = Column(
        Enum(ModerationStatus, name="event_status_enum", native_enum=False),
        nullable=False,
        default=ModerationStatus.PENDING,
        index=True,
    )
    is_published = Column(Boolean, nullable=False, default=False, index=True)
    rejection_reason = Column(Text, nullable=True)
    reviewed_by_admin_id = Column(Integer, ForeignKey("administrators.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    is_sample = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    club = relationship("Club", back_populates="events")
    created_by = relationship("User", foreign_keys=[created_by_user_id])
    reviewed_by = relationship("Administrator", foreign_keys=[reviewed_by_admin_id])
    groups = relationship("EventGroup", back_populates="event", cascade="all, delete-orphan")
    media = relationship("EventMedia", back_populates="event", cascade="all, delete-orphan")
    videos = relationship("Video", back_populates="event")

    __table_args__ = (
        CheckConstraint("cost >= 0", name="ck_events_cost_non_negative"),
        Index("ix_events_public_lookup", "status", "is_published", "event_date"),
    )


# 8. event_groups
class EventGroup(Base):
    __tablename__ = "event_groups"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    group_name = Column(String(20), nullable=False, index=True)

    event = relationship("Event", back_populates="groups")

    __table_args__ = (
        UniqueConstraint("event_id", "group_name", name="uq_event_group"),
    )


# 9. event_media
class EventMedia(Base):
    __tablename__ = "event_media"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="SET NULL"), nullable=True, index=True)
    club_id = Column(Integer, ForeignKey("clubs.id", ondelete="SET NULL"), nullable=True, index=True)
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    media_kind = Column(
        Enum(MediaKind, name="media_kind_enum", native_enum=False),
        nullable=False,
    )
    storage_backend = Column(String(20), nullable=False, default="local")
    storage_key = Column(String(500), nullable=False, unique=True)
    public_url = Column(String(500), nullable=True)
    original_filename = Column(String(255), nullable=False)
    mime_type = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    is_private = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    event = relationship("Event", back_populates="media")


# 10. videos
class Video(Base):
    __tablename__ = "videos"

    id = Column(Integer, primary_key=True, index=True)
    club_id = Column(Integer, ForeignKey("clubs.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(Integer, ForeignKey("events.id", ondelete="SET NULL"), nullable=True, index=True)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(180), nullable=False, index=True)
    description = Column(Text, nullable=False, default="")
    video_url = Column(String(500), nullable=False)
    storage_key = Column(String(500), nullable=False, unique=True)
    mime_type = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=False)

    status = Column(
        Enum(ModerationStatus, name="video_status_enum", native_enum=False),
        nullable=False,
        default=ModerationStatus.PENDING,
        index=True,
    )
    is_published = Column(Boolean, nullable=False, default=False, index=True)
    rejection_reason = Column(Text, nullable=True)
    reviewed_by_admin_id = Column(Integer, ForeignKey("administrators.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    club = relationship("Club", back_populates="videos")
    event = relationship("Event", back_populates="videos")
    uploaded_by = relationship("User", foreign_keys=[uploaded_by_user_id])


# 11. activity_logs
class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_email = Column(String(255), nullable=True)
    actor_role = Column(String(40), nullable=True)
    action = Column(String(120), nullable=False, index=True)
    entity_type = Column(String(60), nullable=False, index=True)
    entity_id = Column(String(80), nullable=True, index=True)
    summary = Column(String(500), nullable=False)
    details = Column(JSON, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    actor = relationship("User", back_populates="activity_logs")


# 12. account_tokens (one-time hashed activation / password setup tokens)
class AccountToken(Base):
    __tablename__ = "account_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), nullable=False, unique=True, index=True)
    purpose = Column(
        Enum(TokenPurpose, name="token_purpose_enum", native_enum=False),
        nullable=False,
        default=TokenPurpose.ACCOUNT_ACTIVATION,
    )
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    user = relationship("User", back_populates="account_tokens")


# 13. site_settings (Admin-controlled website configuration)
class SiteSetting(Base):
    __tablename__ = "site_settings"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(100), unique=True, nullable=False, index=True)
    value = Column(Text, nullable=False, default="")
    description = Column(String(255), nullable=False, default="")
    updated_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

