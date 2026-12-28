from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Club, Event, ModerationStatus, SiteSetting, Video

router = APIRouter(prefix="/public", tags=["Public"])


@router.get("/site-settings")
def get_public_site_settings(db: Session = Depends(get_db)):
    rows = db.query(SiteSetting).all()
    data = {row.key: row.value for row in rows}
    published_events = (
        db.query(Event)
        .filter(Event.status == ModerationStatus.APPROVED, Event.is_published.is_(True))
        .count()
    )
    active_clubs = db.query(Club).filter(Club.is_active.is_(True)).count()
    published_videos = (
        db.query(Video)
        .filter(Video.status == ModerationStatus.APPROVED, Video.is_published.is_(True))
        .count()
    )
    return {
        "settings": data,
        "stats": {
            "published_events": published_events,
            "active_clubs": active_clubs,
            "published_videos": published_videos,
        },
    }


@router.get("/clubs")
def list_public_clubs(db: Session = Depends(get_db)):
    clubs = db.query(Club).filter(Club.is_active.is_(True)).order_by(Club.name.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "logo_url": c.logo_url,
            "category": c.category,
        }
        for c in clubs
    ]

