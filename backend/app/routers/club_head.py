from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from app.audit import log_activity
from app.config import settings
from app.database import get_db
from app.models import (
    Event,
    EventMedia,
    MediaKind,
    ModerationStatus,
    SiteSetting,
    User,
    Video,
)
from app.permissions import require_club_head
from app.schemas import serialize_user_session
from app.storage import storage
from app.validators import read_and_validate_image

router = APIRouter(prefix="/club-head", tags=["Club Head"])


def _max_image_mb(db: Session) -> int:
    row = db.query(SiteSetting).filter(SiteSetting.key == "max_poster_size_mb").first()
    if row and row.value.isdigit():
        return max(1, min(10, int(row.value)))
    return settings.MAX_IMAGE_SIZE_MB


@router.get("/dashboard")
def get_club_head_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club = current_user.club_head_profile.club
    events = db.query(Event).filter(Event.club_id == club.id).all()
    videos = db.query(Video).filter(Video.club_id == club.id).all()

    return {
        "club": {
            "id": club.id,
            "name": club.name,
            "slug": club.slug,
            "description": club.description,
            "logo_url": club.logo_url,
            "contact_email": club.contact_email,
            "category": club.category,
            "is_active": club.is_active,
        },
        "profile": serialize_user_session(current_user),
        "stats": {
            "total_events": len(events),
            "approved_events": sum(1 for e in events if e.status == ModerationStatus.APPROVED),
            "pending_events": sum(1 for e in events if e.status == ModerationStatus.PENDING),
            "rejected_events": sum(1 for e in events if e.status == ModerationStatus.REJECTED),
            "published_events": sum(1 for e in events if e.is_published),
            "total_videos": len(videos),
            "approved_videos": sum(1 for v in videos if v.status == ModerationStatus.APPROVED),
            "pending_videos": sum(1 for v in videos if v.status == ModerationStatus.PENDING),
        },
    }


@router.put("/club")
async def update_my_club(
    request: Request,
    description: Optional[str] = Form(default=None),
    contact_email: Optional[str] = Form(default=None),
    category: Optional[str] = Form(default=None),
    logo: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club = current_user.club_head_profile.club

    if description is not None:
        club.description = description.strip()
    if contact_email is not None:
        club.contact_email = contact_email.strip().lower() or None
    if category is not None:
        club.category = category.strip() or club.category

    if logo is not None and logo.filename:
        data, ext, mime = await read_and_validate_image(
            logo, max_mb=_max_image_mb(db), field_label="Club logo"
        )
        old_key = club.logo_storage_key
        new_key, new_url = storage.save_bytes(data, "logos", ext, mime, private=False)
        club.logo_storage_key = new_key
        club.logo_url = new_url
        db.add(
            EventMedia(
                club_id=club.id,
                owner_user_id=current_user.id,
                media_kind=MediaKind.LOGO,
                storage_backend=storage.backend,
                storage_key=new_key,
                public_url=new_url,
                original_filename=(logo.filename or "logo")[:255],
                mime_type=mime,
                size_bytes=len(data),
                is_private=False,
            )
        )
        storage.delete(old_key, private=False)

    log_activity(
        db,
        actor=current_user,
        action="club.updated_by_head",
        entity_type="club",
        entity_id=club.id,
        summary=f"Club details updated for {club.name}",
        request=request,
    )
    db.commit()
    db.refresh(club)

    return {
        "message": "Club details updated successfully.",
        "club": {
            "id": club.id,
            "name": club.name,
            "slug": club.slug,
            "description": club.description,
            "logo_url": club.logo_url,
            "contact_email": club.contact_email,
            "category": club.category,
            "is_active": club.is_active,
        },
    }


@router.put("/profile")
def update_my_profile(
    request: Request,
    full_name: str = Form(...),
    phone: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    clean_name = full_name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Full name must be at least 2 characters.")
    current_user.full_name = clean_name
    if phone is not None:
        current_user.phone = phone.strip() or None

    log_activity(
        db,
        actor=current_user,
        action="club_head.profile_updated",
        entity_type="user",
        entity_id=current_user.id,
        summary=f"Profile updated by {current_user.email}",
        request=request,
    )
    db.commit()
    return {"message": "Profile updated successfully.", "user": serialize_user_session(current_user)}

