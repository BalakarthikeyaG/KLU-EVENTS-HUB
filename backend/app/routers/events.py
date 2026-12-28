from datetime import date, time
from decimal import Decimal, InvalidOperation
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.audit import log_activity
from app.config import settings
from app.database import get_db
from app.models import (
    Club,
    Event,
    EventGroup,
    EventMedia,
    MediaKind,
    ModerationStatus,
    RoleName,
    SiteSetting,
    User,
    Video,
)
from app.permissions import get_current_user, get_optional_user, require_club_head
from app.schemas import EventOut, serialize_event, serialize_video
from app.storage import storage
from app.validators import read_and_validate_image, validate_groups, validate_http_url

router = APIRouter(prefix="/events", tags=["Events"])


def _get_max_image_mb(db: Session) -> int:
    row = db.query(SiteSetting).filter(SiteSetting.key == "max_poster_size_mb").first()
    if row and row.value.isdigit():
        return max(1, min(10, int(row.value)))
    return settings.MAX_IMAGE_SIZE_MB


def _parse_time(value: str, field_name: str) -> time:
    try:
        parts = value.strip().split(":")
        return time(hour=int(parts[0]), minute=int(parts[1]))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {field_name}. Use HH:MM format.",
        )


def _parse_cost(value: str) -> Decimal:
    try:
        dec = Decimal(str(value).strip() or "0")
    except (InvalidOperation, ValueError):
        raise HTTPException(status_code=400, detail="Event cost must be a valid number (0 for FREE).")
    if dec < 0:
        raise HTTPException(status_code=400, detail="Event cost cannot be negative.")
    return dec.quantize(Decimal("0.01"))


def _parse_groups_field(raw: str) -> List[str]:
    if not raw:
        return []
    import json

    text = raw.strip()
    if text.startswith("["):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return validate_groups([str(x) for x in parsed])
        except json.JSONDecodeError:
            pass
    return validate_groups([item.strip() for item in text.split(",") if item.strip()])


@router.get("", response_model=List[EventOut])
def list_public_events(
    search: Optional[str] = Query(default=None),
    club_id: Optional[int] = Query(default=None),
    group: Optional[str] = Query(default=None),
    event_date: Optional[date] = Query(default=None),
    timing: Optional[str] = Query(default=None, pattern="^(upcoming|completed|all)$"),
    free_only: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Event)
        .join(Club, Event.club_id == Club.id)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(
            Event.status == ModerationStatus.APPROVED,
            Event.is_published.is_(True),
            Club.is_active.is_(True),
        )
    )

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(Event.title.ilike(pattern), Club.name.ilike(pattern), Event.venue.ilike(pattern)))

    if club_id:
        query = query.filter(Event.club_id == club_id)

    if group and group.strip():
        query = query.join(EventGroup, Event.id == EventGroup.event_id).filter(
            EventGroup.group_name == group.strip()
        )

    if event_date:
        query = query.filter(Event.event_date == event_date)

    today = date.today()
    if timing == "upcoming":
        query = query.filter(Event.event_date >= today)
    elif timing == "completed":
        query = query.filter(Event.event_date < today)

    if free_only:
        query = query.filter(Event.cost == 0)

    events = query.order_by(Event.event_date.asc(), Event.start_time.asc()).distinct().all()
    return [serialize_event(ev) for ev in events]


@router.get("/mine", response_model=List[EventOut])
def list_my_club_events(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club_id = current_user.club_head_profile.club_id
    query = (
        db.query(Event)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(Event.club_id == club_id)
    )
    if status_filter and status_filter in {"pending", "approved", "rejected"}:
        query = query.filter(Event.status == ModerationStatus(status_filter))
    events = query.order_by(Event.created_at.desc()).all()
    return [serialize_event(ev) for ev in events]


@router.get("/{event_id}")
def get_event_detail(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    event = (
        db.query(Event)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(Event.id == event_id)
        .first()
    )
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    is_public = event.status == ModerationStatus.APPROVED and event.is_published and event.club.is_active
    can_view_private = False
    if current_user:
        if current_user.role.name == RoleName.ADMIN.value:
            can_view_private = True
        elif (
            current_user.role.name == RoleName.CLUB_HEAD.value
            and current_user.club_head_profile
            and current_user.club_head_profile.club_id == event.club_id
        ):
            can_view_private = True

    if not is_public and not can_view_private:
        raise HTTPException(status_code=404, detail="Event not found or not published yet.")

    videos = (
        db.query(Video)
        .options(joinedload(Video.club), joinedload(Video.event))
        .filter(
            Video.event_id == event.id,
            Video.status == ModerationStatus.APPROVED,
            Video.is_published.is_(True),
        )
        .order_by(Video.created_at.desc())
        .all()
    )
    return {
        "event": serialize_event(event),
        "videos": [serialize_video(v) for v in videos],
    }


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
async def create_event(
    request: Request,
    title: str = Form(...),
    description: str = Form(...),
    cost: str = Form("0"),
    eligible_groups: str = Form(...),
    event_date: date = Form(...),
    start_time: str = Form(...),
    end_time: str = Form(...),
    venue: str = Form(...),
    whatsapp_link: str = Form(...),
    registration_link: str = Form(...),
    poster: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_club_head),
):
    club = current_user.club_head_profile.club
    clean_title = title.strip()
    if len(clean_title) < 3:
        raise HTTPException(status_code=400, detail="Event title must be at least 3 characters.")

    parsed_cost = _parse_cost(cost)
    groups = _parse_groups_field(eligible_groups)
    t_start = _parse_time(start_time, "start time")
    t_end = _parse_time(end_time, "end time")
    if t_end <= t_start:
        raise HTTPException(status_code=400, detail="Event ending time must be after starting time.")

    wa_url = validate_http_url(whatsapp_link, "WhatsApp group link", required=True)
    reg_url = validate_http_url(registration_link, "External registration link", required=True)

    poster_bytes, poster_ext, poster_mime = await read_and_validate_image(
        poster, max_mb=_get_max_image_mb(db), field_label="Event poster"
    )
    poster_key, poster_url = storage.save_bytes(poster_bytes, "posters", poster_ext, poster_mime, private=False)

    event = Event(
        club_id=club.id,
        created_by_user_id=current_user.id,
        title=clean_title,
        description=description.strip(),
        poster_url=poster_url,
        poster_storage_key=poster_key,
        cost=parsed_cost,
        event_date=event_date,
        start_time=t_start,
        end_time=t_end,
        venue=venue.strip(),
        whatsapp_link=wa_url,
        registration_link=reg_url,
        status=ModerationStatus.PENDING,
        is_published=False,
        is_sample=False,
    )
    db.add(event)
    db.flush()

    for grp in groups:
        db.add(EventGroup(event_id=event.id, group_name=grp))

    db.add(
        EventMedia(
            event_id=event.id,
            club_id=club.id,
            owner_user_id=current_user.id,
            media_kind=MediaKind.POSTER,
            storage_backend=storage.backend,
            storage_key=poster_key,
            public_url=poster_url,
            original_filename=(poster.filename or "poster")[:255],
            mime_type=poster_mime,
            size_bytes=len(poster_bytes),
            is_private=False,
        )
    )

    log_activity(
        db,
        actor=current_user,
        action="event.created",
        entity_type="event",
        entity_id=event.id,
        summary=f"Event '{clean_title}' submitted for approval by {club.name}",
        request=request,
    )
    db.commit()

    refreshed = (
        db.query(Event)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(Event.id == event.id)
        .first()
    )
    return serialize_event(refreshed)


@router.put("/{event_id}", response_model=EventOut)
async def update_event(
    event_id: int,
    request: Request,
    title: Optional[str] = Form(default=None),
    description: Optional[str] = Form(default=None),
    cost: Optional[str] = Form(default=None),
    eligible_groups: Optional[str] = Form(default=None),
    event_date: Optional[date] = Form(default=None),
    start_time: Optional[str] = Form(default=None),
    end_time: Optional[str] = Form(default=None),
    venue: Optional[str] = Form(default=None),
    whatsapp_link: Optional[str] = Form(default=None),
    registration_link: Optional[str] = Form(default=None),
    poster: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    event = (
        db.query(Event)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(Event.id == event_id)
        .first()
    )
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    is_admin = current_user.role.name == RoleName.ADMIN.value
    is_owner = (
        current_user.role.name == RoleName.CLUB_HEAD.value
        and current_user.club_head_profile
        and current_user.club_head_profile.club_id == event.club_id
    )
    if not is_admin and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to edit another club's event.",
        )

    if is_admin:
        from app.permissions import has_admin_permission

        if not has_admin_permission(current_user.admin_profile, "manage_events"):
            raise HTTPException(status_code=403, detail="Missing manage_events permission.")

    changed_fields = []
    if title is not None and title.strip():
        event.title = title.strip()
        changed_fields.append("title")
    if description is not None:
        event.description = description.strip()
        changed_fields.append("description")
    if cost is not None:
        event.cost = _parse_cost(cost)
        changed_fields.append("cost")
    if event_date is not None:
        event.event_date = event_date
        changed_fields.append("event_date")

    new_start = _parse_time(start_time, "start time") if start_time is not None else event.start_time
    new_end = _parse_time(end_time, "end time") if end_time is not None else event.end_time
    if new_end <= new_start:
        raise HTTPException(status_code=400, detail="Event ending time must be after starting time.")
    if start_time is not None:
        event.start_time = new_start
        changed_fields.append("start_time")
    if end_time is not None:
        event.end_time = new_end
        changed_fields.append("end_time")

    if venue is not None and venue.strip():
        event.venue = venue.strip()
        changed_fields.append("venue")
    if whatsapp_link is not None:
        event.whatsapp_link = validate_http_url(whatsapp_link, "WhatsApp group link", required=True)
        changed_fields.append("whatsapp_link")
    if registration_link is not None:
        event.registration_link = validate_http_url(registration_link, "External registration link", required=True)
        changed_fields.append("registration_link")

    if eligible_groups is not None:
        groups = _parse_groups_field(eligible_groups)
        db.query(EventGroup).filter(EventGroup.event_id == event.id).delete()
        for grp in groups:
            db.add(EventGroup(event_id=event.id, group_name=grp))
        changed_fields.append("eligible_groups")

    if poster is not None and poster.filename:
        poster_bytes, poster_ext, poster_mime = await read_and_validate_image(
            poster, max_mb=_get_max_image_mb(db), field_label="Event poster"
        )
        old_key = event.poster_storage_key
        new_key, new_url = storage.save_bytes(poster_bytes, "posters", poster_ext, poster_mime, private=False)
        event.poster_storage_key = new_key
        event.poster_url = new_url
        db.add(
            EventMedia(
                event_id=event.id,
                club_id=event.club_id,
                owner_user_id=current_user.id,
                media_kind=MediaKind.POSTER,
                storage_backend=storage.backend,
                storage_key=new_key,
                public_url=new_url,
                original_filename=(poster.filename or "poster")[:255],
                mime_type=poster_mime,
                size_bytes=len(poster_bytes),
                is_private=False,
            )
        )
        storage.delete(old_key, private=False)
        changed_fields.append("poster")

    # Club Head edits re-enter admin review so unapproved changes cannot appear publicly
    if is_owner and not is_admin and changed_fields:
        event.status = ModerationStatus.PENDING
        event.is_published = False
        event.rejection_reason = None

    log_activity(
        db,
        actor=current_user,
        action="event.updated_by_admin" if is_admin else "event.updated_by_club_head",
        entity_type="event",
        entity_id=event.id,
        summary=f"Event '{event.title}' updated ({', '.join(changed_fields) or 'no changes'})",
        details={"changed_fields": changed_fields},
        request=request,
    )
    db.commit()

    refreshed = (
        db.query(Event)
        .options(joinedload(Event.club), joinedload(Event.groups))
        .filter(Event.id == event.id)
        .first()
    )
    return serialize_event(refreshed)


@router.delete("/{event_id}")
def delete_event(
    event_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    is_admin = current_user.role.name == RoleName.ADMIN.value
    is_owner = (
        current_user.role.name == RoleName.CLUB_HEAD.value
        and current_user.club_head_profile
        and current_user.club_head_profile.club_id == event.club_id
    )
    if not is_admin and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete another club's event.",
        )

    if is_admin:
        from app.permissions import has_admin_permission

        if not has_admin_permission(current_user.admin_profile, "manage_events"):
            raise HTTPException(status_code=403, detail="Missing manage_events permission.")

    title = event.title
    poster_key = event.poster_storage_key
    db.delete(event)
    log_activity(
        db,
        actor=current_user,
        action="event.deleted",
        entity_type="event",
        entity_id=event_id,
        summary=f"Event '{title}' deleted by {current_user.email}",
        request=request,
    )
    db.commit()
    storage.delete(poster_key, private=False)
    return {"message": f"Event '{title}' deleted successfully."}

