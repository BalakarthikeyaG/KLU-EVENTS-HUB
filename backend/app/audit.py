from typing import Any, Dict, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import ActivityLog, User
from app.rate_limit import get_client_ip


def log_activity(
    db: Session,
    *,
    action: str,
    entity_type: str,
    summary: str,
    actor: Optional[User] = None,
    entity_id: Optional[Any] = None,
    details: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> ActivityLog:
    entry = ActivityLog(
        actor_user_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        actor_role=actor.role.name if actor and actor.role else "public",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        summary=summary[:500],
        details=details or {},
        ip_address=get_client_ip(request) if request else None,
    )
    db.add(entry)
    return entry

