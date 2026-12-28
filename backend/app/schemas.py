from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth ---
class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)
    expected_role: Optional[str] = None  # "admin" or "club_head"


class ActivateAccountRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class ClubMiniOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    slug: str
    description: str
    logo_url: Optional[str] = None
    category: Optional[str] = None
    is_active: bool


class UserSessionOut(BaseModel):
    id: int
    full_name: str
    email: str
    phone: Optional[str] = None
    role: str
    is_active: bool
    is_activated: bool
    is_suspended: bool
    last_login_at: Optional[datetime] = None
    club: Optional[ClubMiniOut] = None
    register_number: Optional[str] = None
    designation: Optional[str] = None
    admin_permissions: Optional[List[str]] = None
    is_super_admin: bool = False
    admin_title: Optional[str] = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserSessionOut


# --- Clubs ---
class ClubCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    contact_email: Optional[EmailStr] = None
    category: Optional[str] = Field(default="Technical", max_length=80)
    is_active: bool = True


class ClubUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    contact_email: Optional[EmailStr] = None
    category: Optional[str] = Field(default=None, max_length=80)
    is_active: Optional[bool] = None


# --- Events ---
class EventOut(BaseModel):
    id: int
    club_id: int
    club_name: str
    club_logo_url: Optional[str] = None
    club_category: Optional[str] = None
    title: str
    description: str
    poster_url: Optional[str] = None
    cost: float
    is_free: bool
    event_date: date
    start_time: str
    end_time: str
    venue: str
    whatsapp_link: str
    registration_link: str
    eligible_groups: List[str]
    status: str
    is_published: bool
    is_upcoming: bool
    rejection_reason: Optional[str] = None
    is_sample: bool = False
    created_at: datetime
    updated_at: datetime


# --- Videos ---
class VideoOut(BaseModel):
    id: int
    club_id: int
    club_name: str
    event_id: Optional[int] = None
    event_title: Optional[str] = None
    title: str
    description: str
    video_url: str
    mime_type: str
    size_bytes: int
    status: str
    is_published: bool
    rejection_reason: Optional[str] = None
    created_at: datetime


class VideoUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, max_length=2000)
    event_id: Optional[int] = None
    is_published: Optional[bool] = None


# --- Applications ---
class ApplicationOut(BaseModel):
    id: int
    club_name: str
    applicant_name: str
    register_number: str
    email: str
    phone: str
    club_description: str
    club_logo_url: Optional[str] = None
    id_card_endpoint: str
    status: str
    review_note: Optional[str] = None
    submitted_at: datetime
    reviewed_at: Optional[datetime] = None


class ModerationDecisionRequest(BaseModel):
    note: str = Field(default="", max_length=1000)


# --- Admin: Club Heads ---
class AdminClubHeadCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=30)
    club_id: int
    register_number: Optional[str] = Field(default=None, max_length=60)
    designation: str = Field(default="Club Head", max_length=80)
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    send_activation_email: bool = True


class AdminClubHeadUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=30)
    club_id: Optional[int] = None
    register_number: Optional[str] = Field(default=None, max_length=60)
    designation: Optional[str] = Field(default=None, max_length=80)
    is_suspended: Optional[bool] = None
    is_active: Optional[bool] = None


# --- Admin: Administrators ---
class AdminCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    title: str = Field(default="Platform Administrator", max_length=100)
    permissions: List[str] = Field(default_factory=list)
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    send_activation_email: bool = True


class AdminUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    title: Optional[str] = Field(default=None, max_length=100)
    permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None
    is_suspended: Optional[bool] = None


# --- Admin: Site Settings ---
class SiteSettingsUpdate(BaseModel):
    settings: Dict[str, str]


# --- Activity Logs ---
class ActivityLogOut(BaseModel):
    id: int
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    summary: str
    details: Optional[Dict[str, Any]] = None
    ip_address: Optional[str] = None
    created_at: datetime


# Helper serializers
def serialize_user_session(user) -> UserSessionOut:
    club_mini = None
    reg_no = None
    designation = None
    admin_perms = None
    is_super = False
    admin_title = None

    if user.club_head_profile:
        reg_no = user.club_head_profile.register_number
        designation = user.club_head_profile.designation
        if user.club_head_profile.club:
            club_mini = ClubMiniOut.model_validate(user.club_head_profile.club)

    if user.admin_profile:
        is_super = bool(user.admin_profile.is_super_admin)
        admin_perms = user.admin_profile.permissions or []
        admin_title = user.admin_profile.title

    return UserSessionOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role.name if user.role else "",
        is_active=user.is_active,
        is_activated=user.is_activated,
        is_suspended=user.is_suspended,
        last_login_at=user.last_login_at,
        club=club_mini,
        register_number=reg_no,
        designation=designation,
        admin_permissions=admin_perms,
        is_super_admin=is_super,
        admin_title=admin_title,
    )


def serialize_event(event) -> EventOut:
    cost_val = float(Decimal(event.cost))
    today = date.today()
    return EventOut(
        id=event.id,
        club_id=event.club_id,
        club_name=event.club.name if event.club else "Unknown Club",
        club_logo_url=event.club.logo_url if event.club else None,
        club_category=event.club.category if event.club else None,
        title=event.title,
        description=event.description,
        poster_url=event.poster_url,
        cost=cost_val,
        is_free=cost_val <= 0,
        event_date=event.event_date,
        start_time=event.start_time.strftime("%H:%M") if isinstance(event.start_time, time) else str(event.start_time)[:5],
        end_time=event.end_time.strftime("%H:%M") if isinstance(event.end_time, time) else str(event.end_time)[:5],
        venue=event.venue,
        whatsapp_link=event.whatsapp_link,
        registration_link=event.registration_link,
        eligible_groups=sorted([g.group_name for g in event.groups]),
        status=event.status.value if hasattr(event.status, "value") else str(event.status),
        is_published=bool(event.is_published),
        is_upcoming=event.event_date >= today,
        rejection_reason=event.rejection_reason,
        is_sample=bool(event.is_sample),
        created_at=event.created_at,
        updated_at=event.updated_at,
    )


def serialize_video(video) -> VideoOut:
    return VideoOut(
        id=video.id,
        club_id=video.club_id,
        club_name=video.club.name if video.club else "Unknown Club",
        event_id=video.event_id,
        event_title=video.event.title if video.event else None,
        title=video.title,
        description=video.description,
        video_url=video.video_url,
        mime_type=video.mime_type,
        size_bytes=video.size_bytes,
        status=video.status.value if hasattr(video.status, "value") else str(video.status),
        is_published=bool(video.is_published),
        rejection_reason=video.rejection_reason,
        created_at=video.created_at,
    )

