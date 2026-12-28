from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.audit import log_activity
from app.config import settings
from app.database import get_db
from app.models import ClubHeadApplication, EventMedia, MediaKind, ModerationStatus, SiteSetting, User
from app.rate_limit import application_rate_limit
from app.storage import storage
from app.validators import read_and_validate_image

router = APIRouter(prefix="/clubs", tags=["Club Applications"])


def _get_max_image_mb(db: Session) -> int:
    row = db.query(SiteSetting).filter(SiteSetting.key == "max_poster_size_mb").first()
    if row and row.value.isdigit():
        return max(1, min(10, int(row.value)))
    return settings.MAX_IMAGE_SIZE_MB


@router.post("/apply", status_code=status.HTTP_201_CREATED, dependencies=[Depends(application_rate_limit)])
async def submit_club_head_application(
    request: Request,
    club_name: str = Form(...),
    applicant_name: str = Form(...),
    register_number: str = Form(...),
    email: str = Form(...),
    phone: str = Form(...),
    club_description: str = Form(...),
    club_logo: UploadFile = File(...),
    id_card_photo: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    reg_open = db.query(SiteSetting).filter(SiteSetting.key == "club_registration_open").first()
    if reg_open and reg_open.value.lower() == "false":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="New club head registrations are currently closed by the administrator.",
        )

    clean_email = email.strip().lower()
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    clean_club = club_name.strip()
    if len(clean_club) < 2:
        raise HTTPException(status_code=400, detail="Club name must be at least 2 characters.")
    clean_reg = register_number.strip().upper()

    if db.query(User).filter(User.email == clean_email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    existing_app = (
        db.query(ClubHeadApplication)
        .filter(
            ClubHeadApplication.status.in_([ModerationStatus.PENDING, ModerationStatus.APPROVED]),
            or_(
                ClubHeadApplication.email == clean_email,
                and_(
                    ClubHeadApplication.register_number == clean_reg,
                    func.lower(ClubHeadApplication.club_name) == clean_club.lower(),
                ),
            ),
        )
        .first()
    )
    if existing_app:
        if existing_app.status == ModerationStatus.PENDING:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A pending application already exists for this person or club.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An approved application already exists for this person and club.",
        )

    max_mb = _get_max_image_mb(db)
    logo_bytes, logo_ext, logo_mime = await read_and_validate_image(club_logo, max_mb=max_mb, field_label="Club logo")
    id_bytes, id_ext, id_mime = await read_and_validate_image(id_card_photo, max_mb=max_mb, field_label="Student ID card photo")

    logo_key, logo_url = storage.save_bytes(logo_bytes, "logos", logo_ext, logo_mime, private=False)
    id_key, _ = storage.save_bytes(id_bytes, "id_cards", id_ext, id_mime, private=True)

    app_record = ClubHeadApplication(
        club_name=clean_club,
        applicant_name=applicant_name.strip(),
        register_number=register_number.strip().upper(),
        email=clean_email,
        phone=phone.strip(),
        club_description=club_description.strip(),
        club_logo_url=logo_url,
        club_logo_storage_key=logo_key,
        id_card_storage_key=id_key,
        id_card_original_name=(id_card_photo.filename or "id_card")[:255],
        id_card_mime_type=id_mime,
        status=ModerationStatus.PENDING,
    )
    db.add(app_record)
    db.flush()

    db.add(
        EventMedia(
            media_kind=MediaKind.LOGO,
            storage_backend=storage.backend,
            storage_key=logo_key,
            public_url=logo_url,
            original_filename=(club_logo.filename or "logo")[:255],
            mime_type=logo_mime,
            size_bytes=len(logo_bytes),
            is_private=False,
        )
    )
    db.add(
        EventMedia(
            media_kind=MediaKind.ID_CARD,
            storage_backend=storage.backend,
            storage_key=id_key,
            public_url=None,
            original_filename=(id_card_photo.filename or "id_card")[:255],
            mime_type=id_mime,
            size_bytes=len(id_bytes),
            is_private=True,
        )
    )

    log_activity(
        db,
        action="application.submitted",
        entity_type="club_head_application",
        entity_id=app_record.id,
        summary=f"New Club Head application submitted for {clean_club} by {applicant_name.strip()} ({clean_email})",
        request=request,
    )
    db.commit()

    return {
        "id": app_record.id,
        "status": app_record.status.value,
        "message": (
            "Application submitted successfully! Our administrator will review your details and "
            "student ID card. Once approved, you will receive an activation email to set your password."
        ),
    }

