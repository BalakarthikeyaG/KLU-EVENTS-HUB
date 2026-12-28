from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.audit import log_activity
from app.config import settings
from app.database import get_db
from app.models import (
    Club,
    Event,
    EventMedia,
    MediaKind,
    ModerationStatus,
    RoleName,
    SiteSetting,
    User,
    Video,
)
from app.permissions import get_current_user, has_admin_permission, require_club_head
from app.schemas import VideoOut, serialize_video
from app.storage import storage
from app.validators import read_and_validate_video

router = APIRouter(prefix="/videos", tags=["Videos"])


def _get_max_video_mb(db: Session) -> int:
    row = db.query(SiteSetting).filter(SiteSetting.key == "max_video_size_mb").first()
    if row and row.value.isdigit():
        return max(5, min(200, int(row.value)))
    return settings.MAX_VIDEO_SIZE_MB


@router.get("", response_model=List[VideoOut])
def list_public_videos(
    club_id: Optional[int] = Query(default=None),
    event_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Video)
        .join(Club, Video.club_id == Club.id)
        .options(joinedload(Video.club), joinedload(Video.event))
        .filter(
            Video.status == ModerationStatus.APPROVED,
            Video.is_published.is_(True),
            Club.is_active.is_(True),
        )
    )
    if club_id:
        query = query.filter(Video.club_id == club_id)
    if event_id:
        query = query.filter(Video.event_id == event_id)
    return [serialize_video(v) for v in query.order_by(Video.created_at.desc()).all()]


@router.get("/mine", response_model=List[VideoOut])
def list_my_club_videos(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club_id = current_user.club_head_profile.club_id
    videos = (
        db.query(Video)
        .options(joinedload(Video.club), joinedload(Video.event))
        .filter(Video.club_id == club_id)
        .order_by(Video.created_at.desc())
        .all()
    )
    return [serialize_video(v) for v in videos]


@router.post("", response_model=VideoOut, status_code=status.HTTP_201_CREATED)
async def upload_video(
    request: Request,
    title: str = Form(...),
    description: str = Form(""),
    event_id: Optional[int] = Form(default=None),
    video_file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club = current_user.club_head_profile.club
    clean_title = title.strip()
    if len(clean_title) < 2:
        raise HTTPException(status_code=400, detail="Video title must be at least 2 characters.")

    linked_event = None
    if event_id:
        linked_event = db.query(Event).filter(Event.id == event_id, Event.club_id == club.id).first()
        if not linked_event:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only link videos to events belonging to your own club.",
            )

    max_mb = _get_max_video_mb(db)
    data, ext, mime = await read_and_validate_video(video_file, max_mb=max_mb)
    storage_key, video_url = storage.save_bytes(data, "videos", ext, mime, private=False)

    video = Video(
        club_id=club.id,
        event_id=linked_event.id if linked_event else None,
        uploaded_by_user_id=current_user.id,
        title=clean_title,
        description=description.strip(),
        video_url=video_url,
        storage_key=storage_key,
        mime_type=mime,
        size_bytes=len(data),
        status=ModerationStatus.PENDING,
        is_published=False,
    )
    db.add(video)
    db.flush()

    db.add(
        EventMedia(
            event_id=linked_event.id if linked_event else None,
            club_id=club.id,
            owner_user_id=current_user.id,
            media_kind=MediaKind.VIDEO,
            storage_backend=storage.backend,
            storage_key=storage_key,
            public_url=video_url,
            original_filename=(video_file.filename or "video")[:255],
            mime_type=mime,
            size_bytes=len(data),
            is_private=False,
        )
    )

    log_activity(
        db,
        actor=current_user,
        action="video.uploaded",
        entity_type="video",
        entity_id=video.id,
        summary=f"Video '{clean_title}' uploaded by {club.name} (pending admin review)",
        request=request,
    )
    db.commit()

    refreshed = (
        db.query(Video)
        .options(joinedload(Video.club), joinedload(Video.event))
        .filter(Video.id == video.id)
        .first()
    )
    return serialize_video(refreshed)


@router.delete("/{video_id}")
def delete_video(
    video_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    video = db.query(Video).filter(Video.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")

    is_admin = current_user.role.name == RoleName.ADMIN.value
    is_owner = (
        current_user.role.name == RoleName.CLUB_HEAD.value
        and current_user.club_head_profile
        and current_user.club_head_profile.club_id == video.club_id
    )
    if not is_admin and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete another club's video.",
        )
    if is_admin and not has_admin_permission(current_user.admin_profile, "manage_videos"):
        raise HTTPException(status_code=403, detail="Missing manage_videos permission.")

    title = video.title
    key = video.storage_key
    db.delete(video)
    log_activity(
        db,
        actor=current_user,
        action="video.deleted",
        entity_type="video",
        entity_id=video_id,
        summary=f"Video '{title}' deleted by {current_user.email}",
        request=request,
    )
    db.commit()
    storage.delete(key, private=False)
    return {"message": f"Video '{title}' deleted."}

