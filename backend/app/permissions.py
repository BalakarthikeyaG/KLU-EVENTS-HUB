from typing import Callable, List, Optional

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.database import get_db
from app.models import Administrator, ClubHead, RoleName, User
from app.security import decode_access_token

ALL_ADMIN_PERMISSIONS: List[str] = [
    "manage_applications",
    "manage_club_heads",
    "manage_clubs",
    "manage_events",
    "manage_videos",
    "manage_users",
    "manage_admins",
    "manage_settings",
    "view_logs",
]


def _extract_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token:
            return token
    cookie_token = request.cookies.get(settings.ACCESS_COOKIE_NAME)
    if cookie_token:
        return cookie_token
    return None


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = _extract_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )

    payload = decode_access_token(token)
    sub = payload.get("sub")
    if not sub or not str(sub).isdigit():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject.")

    user = (
        db.query(User)
        .options(
            joinedload(User.role),
            joinedload(User.club_head_profile).joinedload(ClubHead.club),
            joinedload(User.admin_profile),
        )
        .filter(User.id == int(sub))
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found.")
    if not user.is_active or user.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account is inactive or suspended.")
    if not user.is_activated:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Please activate your account first.")
    if int(payload.get("tv", -1)) != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been invalidated. Please log in again.",
        )
    return user


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> Optional[User]:
    token = _extract_token(request)
    if not token:
        return None
    try:
        return get_current_user(request, db)
    except HTTPException:
        return None


def require_club_head(user: User = Depends(get_current_user)) -> User:
    if not user.role or user.role.name != RoleName.CLUB_HEAD.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Club Head access required.",
        )
    if not user.club_head_profile or not user.club_head_profile.club:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No club is associated with this account.",
        )
    if not user.club_head_profile.club.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your associated club is currently deactivated. Contact an administrator.",
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.role or user.role.name != RoleName.ADMIN.value or not user.admin_profile:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return user


def has_admin_permission(admin_profile: Administrator, permission: str) -> bool:
    if admin_profile.is_super_admin:
        return True
    perms = admin_profile.permissions or []
    return "*" in perms or permission in perms


def require_admin_permission(permission: str) -> Callable:
    def _checker(user: User = Depends(require_admin)) -> User:
        if not has_admin_permission(user.admin_profile, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not have permission to perform this action ({permission}).",
            )
        return user

    return _checker

