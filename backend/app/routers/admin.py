from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.audit import log_activity
from app.config import settings
from app.database import get_db
from app.email_service import (
    send_admin_invite_email,
    send_club_head_activation_email,
    send_club_head_rejection_email,
)
from app.models import (
    AccountToken,
    ActivityLog,
    Administrator,
    Club,
    ClubHead,
    ClubHeadApplication,
    Event,
    ModerationStatus,
    Role,
    RoleName,
    SiteSetting,
    TokenPurpose,
    User,
    Video,
)
from app.permissions import ALL_ADMIN_PERMISSIONS, require_admin, require_admin_permission
from app.schemas import (
    ActivityLogOut,
    AdminClubHeadCreate,
    AdminClubHeadUpdate,
    AdminCreateRequest,
    AdminUpdateRequest,
    ApplicationOut,
    ClubCreateRequest,
    ClubUpdateRequest,
    ModerationDecisionRequest,
    SiteSettingsUpdate,
    VideoUpdateRequest,
    serialize_event,
    serialize_video,
)
from app.security import generate_one_time_token, generate_unusable_password_hash, hash_password
from app.storage import storage
from app.validators import slugify, validate_password_strength

router = APIRouter(prefix="/admin", tags=["Administration"])


def _issue_activation_token(db: Session, user: User) -> str:
    raw, digest = generate_one_time_token()
    expires = datetime.now(timezone.utc) + timedelta(hours=settings.ACTIVATION_TOKEN_EXPIRE_HOURS)
    db.add(
        AccountToken(
            user_id=user.id,
            token_hash=digest,
            purpose=TokenPurpose.ACCOUNT_ACTIVATION,
            expires_at=expires,
        )
    )
    return f"{settings.FRONTEND_URL.rstrip('/')}/activate-account?token={raw}"


def _unique_club_slug(db: Session, name: str) -> str:
    base = slugify(name)
    candidate = base
    counter = 2
    while db.query(Club).filter(Club.slug == candidate).first():
        candidate = f"{base}-{counter}"
        counter += 1
    return candidate


# --- Overview ---
@router.get("/overview")
def admin_overview(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
):
    recent_logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(12).all()
    return {
        "metrics": {
            "total_clubs": db.query(Club).count(),
            "active_clubs": db.query(Club).filter(Club.is_active.is_(True)).count(),
            "total_club_heads": db.query(ClubHead).count(),
            "pending_applications": db.query(ClubHeadApplication)
            .filter(ClubHeadApplication.status == ModerationStatus.PENDING)
            .count(),
            "total_events": db.query(Event).count(),
            "published_events": db.query(Event)
            .filter(Event.status == ModerationStatus.APPROVED, Event.is_published.is_(True))
            .count(),
            "pending_events": db.query(Event).filter(Event.status == ModerationStatus.PENDING).count(),
            "total_videos": db.query(Video).count(),
            "pending_videos": db.query(Video).filter(Video.status == ModerationStatus.PENDING).count(),
            "total_admins": db.query(Administrator).count(),
        },
        "recent_activity": [
            {
                "id": log.id,
                "actor_email": log.actor_email,
                "actor_role": log.actor_role,
                "action": log.action,
                "entity_type": log.entity_type,
                "entity_id": log.entity_id,
                "summary": log.summary,
                "created_at": log.created_at,
            }
            for log in recent_logs
        ],
    }


# --- Club Applications ---
@router.get("/club-applications", response_model=List[ApplicationOut])
def list_club_applications(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_applications")),
):
    query = db.query(ClubHeadApplication)
    if status_filter in {"pending", "approved", "rejected", "removed"}:
        query = query.filter(ClubHeadApplication.status == ModerationStatus(status_filter))
    apps = query.order_by(ClubHeadApplication.submitted_at.desc()).all()
    return [
        ApplicationOut(
            id=a.id,
            club_name=a.club_name,
            applicant_name=a.applicant_name,
            register_number=a.register_number,
            email=a.email,
            phone=a.phone,
            club_description=a.club_description,
            club_logo_url=a.club_logo_url,
            id_card_endpoint=f"{settings.API_PREFIX}/admin/club-applications/{a.id}/id-card",
            status=a.status.value,
            review_note=a.review_note,
            submitted_at=a.submitted_at,
            reviewed_at=a.reviewed_at,
        )
        for a in apps
    ]


@router.get("/club-applications/{app_id}/id-card")
def get_application_id_card(
    app_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_applications")),
):
    """Serves private student ID card photo strictly to authorized administrators."""
    app_row = db.query(ClubHeadApplication).filter(ClubHeadApplication.id == app_id).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found.")
    try:
        data = storage.read_private_bytes(app_row.id_card_storage_key)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="ID card file is unavailable on storage.")
    return Response(
        content=data,
        media_type=app_row.id_card_mime_type,
        headers={"Cache-Control": "no-store, private"},
    )


@router.post("/club-applications/{app_id}/approve")
def approve_club_application(
    app_id: int,
    payload: ModerationDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_applications")),
):
    app_row = db.query(ClubHeadApplication).filter(ClubHeadApplication.id == app_id).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app_row.status != ModerationStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"Application is already {app_row.status.value}.")

    if db.query(User).filter(User.email == app_row.email).first():
        raise HTTPException(
            status_code=409,
            detail="An account with this applicant's email already exists.",
        )

    # Create or reuse club by exact case-insensitive name
    club = db.query(Club).filter(Club.name.ilike(app_row.club_name)).first()
    if not club:
        club = Club(
            name=app_row.club_name,
            slug=_unique_club_slug(db, app_row.club_name),
            description=app_row.club_description,
            logo_url=app_row.club_logo_url,
            logo_storage_key=app_row.club_logo_storage_key,
            contact_email=app_row.email,
            is_active=True,
        )
        db.add(club)
        db.flush()

    club_head_role = db.query(Role).filter(Role.name == RoleName.CLUB_HEAD.value).first()
    new_user = User(
        role_id=club_head_role.id,
        full_name=app_row.applicant_name,
        email=app_row.email,
        phone=app_row.phone,
        password_hash=generate_unusable_password_hash(),
        is_active=True,
        is_activated=False,
        is_suspended=False,
    )
    db.add(new_user)
    db.flush()

    db.add(
        ClubHead(
            user_id=new_user.id,
            club_id=club.id,
            register_number=app_row.register_number,
            designation="Club Head",
            is_primary=True,
        )
    )

    activation_link = _issue_activation_token(db, new_user)

    app_row.status = ModerationStatus.APPROVED
    app_row.review_note = payload.note.strip() or "Approved"
    app_row.reviewed_by_admin_id = admin_user.admin_profile.id
    app_row.reviewed_at = datetime.now(timezone.utc)
    app_row.created_club_id = club.id
    app_row.created_user_id = new_user.id

    log_activity(
        db,
        actor=admin_user,
        action="application.approved",
        entity_type="club_head_application",
        entity_id=app_row.id,
        summary=f"Approved Club Head application for {club.name} ({app_row.email})",
        request=request,
    )
    db.commit()

    email_result = send_club_head_activation_email(
        to_email=app_row.email,
        applicant_name=app_row.applicant_name,
        club_name=club.name,
        activation_link=activation_link,
        expire_hours=settings.ACTIVATION_TOKEN_EXPIRE_HOURS,
    )

    resp = {
        "message": f"Approved {app_row.applicant_name} for {club.name}. Activation link generated.",
        "email_delivery": email_result,
        "club_id": club.id,
        "user_id": new_user.id,
    }
    # Only expose link in non-production environments when email was not delivered via SMTP
    if not settings.is_production and email_result.get("status") != "sent":
        resp["dev_activation_link"] = activation_link
    return resp


@router.post("/club-applications/{app_id}/reject")
def reject_club_application(
    app_id: int,
    payload: ModerationDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_applications")),
):
    app_row = db.query(ClubHeadApplication).filter(ClubHeadApplication.id == app_id).first()
    if not app_row:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app_row.status != ModerationStatus.PENDING:
        raise HTTPException(status_code=400, detail=f"Application is already {app_row.status.value}.")

    app_row.status = ModerationStatus.REJECTED
    app_row.review_note = payload.note.strip() or "Application did not meet verification criteria."
    app_row.reviewed_by_admin_id = admin_user.admin_profile.id
    app_row.reviewed_at = datetime.now(timezone.utc)

    log_activity(
        db,
        actor=admin_user,
        action="application.rejected",
        entity_type="club_head_application",
        entity_id=app_row.id,
        summary=f"Rejected Club Head application for {app_row.club_name} ({app_row.email})",
        details={"reason": app_row.review_note},
        request=request,
    )
    db.commit()

    email_result = send_club_head_rejection_email(
        to_email=app_row.email,
        applicant_name=app_row.applicant_name,
        club_name=app_row.club_name,
        reason=app_row.review_note,
    )
    return {"message": "Application rejected and notification processed.", "email_delivery": email_result}


# --- Manage Club Heads ---
@router.get("/club-heads")
def list_club_heads(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_club_heads")),
):
    heads = (
        db.query(ClubHead)
        .options(joinedload(ClubHead.user), joinedload(ClubHead.club))
        .order_by(ClubHead.created_at.desc())
        .all()
    )
    return [
        {
            "id": h.id,
            "user_id": h.user_id,
            "full_name": h.user.full_name,
            "email": h.user.email,
            "phone": h.user.phone,
            "club_id": h.club_id,
            "club_name": h.club.name,
            "register_number": h.register_number,
            "designation": h.designation,
            "is_active": h.user.is_active,
            "is_activated": h.user.is_activated,
            "is_suspended": h.user.is_suspended,
            "last_login_at": h.user.last_login_at,
            "created_at": h.created_at,
        }
        for h in heads
    ]


@router.post("/club-heads", status_code=status.HTTP_201_CREATED)
def create_club_head(
    payload: AdminClubHeadCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_club_heads")),
):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email is already registered.")
    club = db.query(Club).filter(Club.id == payload.club_id).first()
    if not club:
        raise HTTPException(status_code=404, detail="Selected club not found.")

    role = db.query(Role).filter(Role.name == RoleName.CLUB_HEAD.value).first()
    if payload.password:
        validate_password_strength(payload.password)
        pwd_hash = hash_password(payload.password)
        activated = True
    else:
        pwd_hash = generate_unusable_password_hash()
        activated = False

    user = User(
        role_id=role.id,
        full_name=payload.full_name.strip(),
        email=email,
        phone=payload.phone,
        password_hash=pwd_hash,
        is_active=True,
        is_activated=activated,
        is_suspended=False,
    )
    db.add(user)
    db.flush()

    head = ClubHead(
        user_id=user.id,
        club_id=club.id,
        register_number=payload.register_number,
        designation=payload.designation.strip() or "Club Head",
        is_primary=False,
    )
    db.add(head)

    dev_link = None
    email_result = None
    if not activated and payload.send_activation_email:
        link = _issue_activation_token(db, user)
        log_activity(
            db,
            actor=admin_user,
            action="club_head.created",
            entity_type="club_head",
            entity_id=head.id,
            summary=f"Created Club Head {email} for {club.name} (activation invite)",
            request=request,
        )
        db.commit()
        email_result = send_club_head_activation_email(
            email, user.full_name, club.name, link, settings.ACTIVATION_TOKEN_EXPIRE_HOURS
        )
        if not settings.is_production and email_result.get("mode") == "dev_outbox":
            dev_link = link
    else:
        log_activity(
            db,
            actor=admin_user,
            action="club_head.created",
            entity_type="club_head",
            entity_id=head.id,
            summary=f"Created Club Head {email} for {club.name}",
            request=request,
        )
        db.commit()

    return {
        "id": head.id,
        "user_id": user.id,
        "message": f"Club Head added to {club.name}.",
        "email_delivery": email_result,
        "dev_activation_link": dev_link,
    }


@router.put("/club-heads/{head_id}")
def update_club_head(
    head_id: int,
    payload: AdminClubHeadUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_club_heads")),
):
    head = db.query(ClubHead).options(joinedload(ClubHead.user)).filter(ClubHead.id == head_id).first()
    if not head:
        raise HTTPException(status_code=404, detail="Club Head not found.")

    if payload.full_name is not None:
        head.user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        head.user.phone = payload.phone.strip() or None
    if payload.club_id is not None:
        club = db.query(Club).filter(Club.id == payload.club_id).first()
        if not club:
            raise HTTPException(status_code=404, detail="Target club not found.")
        head.club_id = club.id
    if payload.register_number is not None:
        head.register_number = payload.register_number.strip().upper() or None
    if payload.designation is not None:
        head.designation = payload.designation.strip() or "Club Head"
    if payload.is_suspended is not None:
        head.user.is_suspended = payload.is_suspended
        if payload.is_suspended:
            head.user.token_version += 1
    if payload.is_active is not None:
        head.user.is_active = payload.is_active
        if not payload.is_active:
            head.user.token_version += 1

    log_activity(
        db,
        actor=admin_user,
        action="club_head.updated",
        entity_type="club_head",
        entity_id=head.id,
        summary=f"Updated Club Head {head.user.email}",
        details=payload.model_dump(exclude_none=True),
        request=request,
    )
    db.commit()
    return {"message": "Club Head updated successfully."}


@router.delete("/club-heads/{head_id}")
def delete_club_head(
    head_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_club_heads")),
):
    head = db.query(ClubHead).options(joinedload(ClubHead.user)).filter(ClubHead.id == head_id).first()
    if not head:
        raise HTTPException(status_code=404, detail="Club Head not found.")
    email = head.user.email
    user_id = head.user_id

    # Mark linked approved registration requests as "removed" and keep them as history
    linked_apps = (
        db.query(ClubHeadApplication)
        .filter(
            or_(
                ClubHeadApplication.created_user_id == user_id,
                ClubHeadApplication.email == email,
            ),
            ClubHeadApplication.status == ModerationStatus.APPROVED,
        )
        .all()
    )
    now = datetime.now(timezone.utc)
    for app_row in linked_apps:
        app_row.status = ModerationStatus.REMOVED
        app_row.review_note = f"Club head removed by {admin_user.email}"
        app_row.reviewed_by_admin_id = admin_user.admin_profile.id
        app_row.reviewed_at = now

    head.user.token_version += 1
    db.delete(head.user)  # Cascades to ClubHead; created_user_id becomes NULL via SET NULL
    log_activity(
        db,
        actor=admin_user,
        action="club_head.deleted",
        entity_type="club_head",
        entity_id=head_id,
        summary=f"Removed Club Head account {email}",
        request=request,
    )
    db.commit()
    return {"message": f"Club Head {email} removed."}


@router.post("/club-heads/{head_id}/resend-activation")
def resend_club_head_activation(
    head_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_club_heads")),
):
    head = (
        db.query(ClubHead)
        .options(joinedload(ClubHead.user), joinedload(ClubHead.club))
        .filter(ClubHead.id == head_id)
        .first()
    )
    if not head:
        raise HTTPException(status_code=404, detail="Club Head not found.")
    if head.user.is_activated:
        raise HTTPException(status_code=400, detail="This Club Head account is already activated.")
    if head.user.is_suspended:
        raise HTTPException(status_code=400, detail="Cannot send activation email to a suspended account.")

    activation_link = _issue_activation_token(db, head.user)
    log_activity(
        db,
        actor=admin_user,
        action="club_head.activation_resent",
        entity_type="club_head",
        entity_id=head.id,
        summary=f"Resent activation email to {head.user.email}",
        request=request,
    )
    db.commit()

    email_result = send_club_head_activation_email(
        to_email=head.user.email,
        applicant_name=head.user.full_name,
        club_name=head.club.name if head.club else "KLU Club",
        activation_link=activation_link,
        expire_hours=settings.ACTIVATION_TOKEN_EXPIRE_HOURS,
    )
    resp = {
        "message": f"Activation email processed for {head.user.email}.",
        "email_delivery": email_result,
    }
    if not settings.is_production and email_result.get("status") != "sent":
        resp["dev_activation_link"] = activation_link
    return resp


# --- Manage Clubs ---
@router.get("/clubs")
def list_all_clubs(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_clubs")),
):
    clubs = db.query(Club).order_by(Club.name.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "logo_url": c.logo_url,
            "contact_email": c.contact_email,
            "category": c.category,
            "is_active": c.is_active,
            "events_count": db.query(Event).filter(Event.club_id == c.id).count(),
            "heads_count": db.query(ClubHead).filter(ClubHead.club_id == c.id).count(),
            "created_at": c.created_at,
        }
        for c in clubs
    ]


@router.post("/clubs", status_code=status.HTTP_201_CREATED)
def create_club(
    payload: ClubCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_clubs")),
):
    if db.query(Club).filter(Club.name.ilike(payload.name.strip())).first():
        raise HTTPException(status_code=409, detail="A club with this name already exists.")
    club = Club(
        name=payload.name.strip(),
        slug=_unique_club_slug(db, payload.name),
        description=payload.description.strip(),
        contact_email=payload.contact_email.lower() if payload.contact_email else None,
        category=payload.category,
        is_active=payload.is_active,
    )
    db.add(club)
    db.flush()
    log_activity(
        db,
        actor=admin_user,
        action="club.created",
        entity_type="club",
        entity_id=club.id,
        summary=f"Created club '{club.name}'",
        request=request,
    )
    db.commit()
    return {"id": club.id, "name": club.name, "message": "Club created."}


@router.put("/clubs/{club_id}")
def update_club(
    club_id: int,
    payload: ClubUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_clubs")),
):
    club = db.query(Club).filter(Club.id == club_id).first()
    if not club:
        raise HTTPException(status_code=404, detail="Club not found.")
    if payload.name is not None:
        club.name = payload.name.strip()
    if payload.description is not None:
        club.description = payload.description.strip()
    if payload.contact_email is not None:
        club.contact_email = payload.contact_email.lower()
    if payload.category is not None:
        club.category = payload.category.strip()
    if payload.is_active is not None:
        club.is_active = payload.is_active
    log_activity(
        db,
        actor=admin_user,
        action="club.updated",
        entity_type="club",
        entity_id=club.id,
        summary=f"Updated club '{club.name}'",
        request=request,
    )
    db.commit()
    return {"message": "Club updated."}


@router.delete("/clubs/{club_id}")
def delete_club(
    club_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_clubs")),
):
    club = db.query(Club).filter(Club.id == club_id).first()
    if not club:
        raise HTTPException(status_code=404, detail="Club not found.")
    name = club.name
    db.delete(club)
    log_activity(
        db,
        actor=admin_user,
        action="club.deleted",
        entity_type="club",
        entity_id=club_id,
        summary=f"Deleted club '{name}'",
        request=request,
    )
    db.commit()
    return {"message": f"Club '{name}' deleted."}


# --- Manage Events ---
@router.get("/events")
def list_all_events(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_events")),
):
    query = (
        db.query(Event)
        .join(Club, Event.club_id == Club.id)
        .options(joinedload(Event.club), joinedload(Event.groups))
    )
    if status_filter in {"pending", "approved", "rejected", "removed"}:
        query = query.filter(Event.status == ModerationStatus(status_filter))
    if search and search.strip():
        pat = f"%{search.strip()}%"
        query = query.filter(or_(Event.title.ilike(pat), Club.name.ilike(pat)))
    return [serialize_event(ev) for ev in query.order_by(Event.created_at.desc()).all()]


@router.post("/events/{event_id}/approve")
def approve_event(
    event_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_events")),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    event.status = ModerationStatus.APPROVED
    event.is_published = True
    event.rejection_reason = None
    event.reviewed_by_admin_id = admin_user.admin_profile.id
    event.reviewed_at = datetime.now(timezone.utc)
    log_activity(
        db,
        actor=admin_user,
        action="event.approved",
        entity_type="event",
        entity_id=event.id,
        summary=f"Approved & published event '{event.title}'",
        request=request,
    )
    db.commit()
    return {"message": f"Event '{event.title}' approved and published."}


@router.post("/events/{event_id}/reject")
def reject_event(
    event_id: int,
    payload: ModerationDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_events")),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    event.status = ModerationStatus.REJECTED
    event.is_published = False
    event.rejection_reason = payload.note.strip() or "Event did not pass moderation review."
    event.reviewed_by_admin_id = admin_user.admin_profile.id
    event.reviewed_at = datetime.now(timezone.utc)
    log_activity(
        db,
        actor=admin_user,
        action="event.rejected",
        entity_type="event",
        entity_id=event.id,
        summary=f"Rejected event '{event.title}'",
        details={"reason": event.rejection_reason},
        request=request,
    )
    db.commit()
    return {"message": f"Event '{event.title}' rejected."}


@router.post("/events/{event_id}/unpublish")
def unpublish_event(
    event_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_events")),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")
    event.is_published = not event.is_published
    log_activity(
        db,
        actor=admin_user,
        action="event.publish_toggled",
        entity_type="event",
        entity_id=event.id,
        summary=f"Set event '{event.title}' published={event.is_published}",
        request=request,
    )
    db.commit()
    return {"message": "Event publish state updated.", "is_published": event.is_published}


# --- Manage Videos ---
@router.get("/videos")
def list_all_videos(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_videos")),
):
    query = db.query(Video).options(joinedload(Video.club), joinedload(Video.event))
    if status_filter in {"pending", "approved", "rejected", "removed"}:
        query = query.filter(Video.status == ModerationStatus(status_filter))
    return [serialize_video(v) for v in query.order_by(Video.created_at.desc()).all()]


@router.post("/videos/{video_id}/approve")
def approve_video(
    video_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_videos")),
):
    video = db.query(Video).filter(Video.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    video.status = ModerationStatus.APPROVED
    video.is_published = True
    video.rejection_reason = None
    video.reviewed_by_admin_id = admin_user.admin_profile.id
    video.reviewed_at = datetime.now(timezone.utc)
    log_activity(
        db,
        actor=admin_user,
        action="video.approved",
        entity_type="video",
        entity_id=video.id,
        summary=f"Approved & published video '{video.title}'",
        request=request,
    )
    db.commit()
    return {"message": f"Video '{video.title}' approved."}


@router.post("/videos/{video_id}/reject")
def reject_video(
    video_id: int,
    payload: ModerationDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_videos")),
):
    video = db.query(Video).filter(Video.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    video.status = ModerationStatus.REJECTED
    video.is_published = False
    video.rejection_reason = payload.note.strip() or "Video did not pass moderation review."
    video.reviewed_by_admin_id = admin_user.admin_profile.id
    video.reviewed_at = datetime.now(timezone.utc)
    log_activity(
        db,
        actor=admin_user,
        action="video.rejected",
        entity_type="video",
        entity_id=video.id,
        summary=f"Rejected video '{video.title}'",
        request=request,
    )
    db.commit()
    return {"message": f"Video '{video.title}' rejected."}


@router.put("/videos/{video_id}")
def update_video(
    video_id: int,
    payload: VideoUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_videos")),
):
    video = db.query(Video).filter(Video.id == video_id).first()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")
    if payload.title is not None:
        video.title = payload.title.strip()
    if payload.description is not None:
        video.description = payload.description.strip()
    if payload.is_published is not None:
        video.is_published = payload.is_published
    log_activity(
        db,
        actor=admin_user,
        action="video.updated",
        entity_type="video",
        entity_id=video.id,
        summary=f"Updated video '{video.title}'",
        request=request,
    )
    db.commit()
    return {"message": "Video updated."}


# --- Manage Users / Students ---
@router.get("/users")
def list_users(
    role: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_users")),
):
    query = db.query(User).join(Role, User.role_id == Role.id).options(joinedload(User.role))
    if role:
        query = query.filter(Role.name == role)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        query = query.filter(or_(User.full_name.ilike(pat), User.email.ilike(pat)))
    users = query.order_by(User.created_at.desc()).all()
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "role": u.role.name,
            "is_active": u.is_active,
            "is_activated": u.is_activated,
            "is_suspended": u.is_suspended,
            "last_login_at": u.last_login_at,
            "created_at": u.created_at,
        }
        for u in users
    ]


@router.put("/users/{user_id}/toggle-active")
def toggle_user_active(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_users")),
):
    user = db.query(User).options(joinedload(User.admin_profile)).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.id == admin_user.id:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account.")
    if user.admin_profile and user.admin_profile.is_super_admin:
        raise HTTPException(status_code=403, detail="Primary administrator cannot be deactivated.")

    user.is_suspended = not user.is_suspended
    if user.is_suspended:
        user.token_version += 1
    log_activity(
        db,
        actor=admin_user,
        action="user.suspension_toggled",
        entity_type="user",
        entity_id=user.id,
        summary=f"Set suspended={user.is_suspended} for {user.email}",
        request=request,
    )
    db.commit()
    return {"message": "User status updated.", "is_suspended": user.is_suspended}


# --- Manage Administrators ---
@router.get("/administrators")
def list_administrators(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_admins")),
):
    admins = (
        db.query(Administrator)
        .options(joinedload(Administrator.user))
        .order_by(Administrator.is_super_admin.desc(), Administrator.created_at.asc())
        .all()
    )
    return {
        "available_permissions": ALL_ADMIN_PERMISSIONS,
        "administrators": [
            {
                "id": a.id,
                "user_id": a.user_id,
                "full_name": a.user.full_name,
                "email": a.user.email,
                "title": a.title,
                "is_super_admin": a.is_super_admin,
                "permissions": a.permissions or [],
                "is_active": a.user.is_active,
                "is_activated": a.user.is_activated,
                "is_suspended": a.user.is_suspended,
                "last_login_at": a.user.last_login_at,
                "created_at": a.created_at,
            }
            for a in admins
        ],
    }


@router.post("/administrators", status_code=status.HTTP_201_CREATED)
def create_administrator(
    payload: AdminCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_admins")),
):
    if not admin_user.admin_profile.is_super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Primary Administrator can create new administrator accounts.",
        )
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email is already registered.")

    valid_perms = [p for p in payload.permissions if p in ALL_ADMIN_PERMISSIONS]
    admin_role = db.query(Role).filter(Role.name == RoleName.ADMIN.value).first()

    if payload.password:
        validate_password_strength(payload.password)
        pwd_hash = hash_password(payload.password)
        activated = True
    else:
        pwd_hash = generate_unusable_password_hash()
        activated = False

    user = User(
        role_id=admin_role.id,
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=pwd_hash,
        is_active=True,
        is_activated=activated,
        is_suspended=False,
    )
    db.add(user)
    db.flush()

    profile = Administrator(
        user_id=user.id,
        is_super_admin=False,
        permissions=valid_perms,
        title=payload.title.strip() or "Platform Administrator",
    )
    db.add(profile)

    dev_link = None
    email_result = None
    if not activated and payload.send_activation_email:
        link = _issue_activation_token(db, user)
        log_activity(
            db,
            actor=admin_user,
            action="admin.created",
            entity_type="administrator",
            entity_id=profile.id,
            summary=f"Invited new administrator {email}",
            details={"permissions": valid_perms},
            request=request,
        )
        db.commit()
        email_result = send_admin_invite_email(
            email, user.full_name, link, settings.ACTIVATION_TOKEN_EXPIRE_HOURS
        )
        if not settings.is_production and email_result.get("mode") == "dev_outbox":
            dev_link = link
    else:
        log_activity(
            db,
            actor=admin_user,
            action="admin.created",
            entity_type="administrator",
            entity_id=profile.id,
            summary=f"Created administrator {email}",
            details={"permissions": valid_perms},
            request=request,
        )
        db.commit()

    return {
        "id": profile.id,
        "message": "Administrator account created.",
        "email_delivery": email_result,
        "dev_activation_link": dev_link,
    }


@router.put("/administrators/{admin_id}")
def update_administrator(
    admin_id: int,
    payload: AdminUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_admins")),
):
    if not admin_user.admin_profile.is_super_admin:
        raise HTTPException(
            status_code=403,
            detail="Only the Primary Administrator can modify administrator permissions.",
        )
    target = db.query(Administrator).options(joinedload(Administrator.user)).filter(Administrator.id == admin_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Administrator not found.")
    if target.is_super_admin and (payload.is_suspended or payload.is_active is False):
        raise HTTPException(status_code=403, detail="Cannot deactivate the Primary Administrator.")

    if payload.full_name is not None:
        target.user.full_name = payload.full_name.strip()
    if payload.title is not None:
        target.title = payload.title.strip()
    if payload.permissions is not None and not target.is_super_admin:
        target.permissions = [p for p in payload.permissions if p in ALL_ADMIN_PERMISSIONS]
    if payload.is_active is not None:
        target.user.is_active = payload.is_active
    if payload.is_suspended is not None:
        target.user.is_suspended = payload.is_suspended
        if payload.is_suspended:
            target.user.token_version += 1

    log_activity(
        db,
        actor=admin_user,
        action="admin.updated",
        entity_type="administrator",
        entity_id=target.id,
        summary=f"Updated administrator {target.user.email}",
        request=request,
    )
    db.commit()
    return {"message": "Administrator updated."}


# --- Website Settings ---
@router.get("/settings")
def get_site_settings(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("manage_settings")),
):
    rows = db.query(SiteSetting).order_by(SiteSetting.key.asc()).all()
    return [
        {"key": r.key, "value": r.value, "description": r.description, "updated_at": r.updated_at}
        for r in rows
    ]


@router.put("/settings")
def update_site_settings(
    payload: SiteSettingsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin_permission("manage_settings")),
):
    updated_keys = []
    for key, val in payload.settings.items():
        row = db.query(SiteSetting).filter(SiteSetting.key == key).first()
        if row:
            row.value = str(val)
            row.updated_by_user_id = admin_user.id
            updated_keys.append(key)
    log_activity(
        db,
        actor=admin_user,
        action="settings.updated",
        entity_type="site_settings",
        summary=f"Updated website settings: {', '.join(updated_keys)}",
        details={"keys": updated_keys},
        request=request,
    )
    db.commit()
    return {"message": "Website settings saved.", "updated_keys": updated_keys}


# --- Activity Logs ---
@router.get("/activity-logs", response_model=List[ActivityLogOut])
def get_activity_logs(
    action: Optional[str] = Query(default=None),
    entity_type: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin_permission("view_logs")),
):
    query = db.query(ActivityLog)
    if action:
        query = query.filter(ActivityLog.action.ilike(f"%{action.strip()}%"))
    if entity_type:
        query = query.filter(ActivityLog.entity_type == entity_type.strip())
    return query.order_by(ActivityLog.created_at.desc()).limit(limit).all()

