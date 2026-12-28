from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session, joinedload

from app.audit import log_activity
from app.database import get_db
from app.models import AccountToken, ClubHead, RoleName, TokenPurpose, User
from app.permissions import get_current_user
from app.rate_limit import auth_rate_limit
from app.schemas import (
    ActivateAccountRequest,
    ChangePasswordRequest,
    LoginRequest,
    LoginResponse,
    serialize_user_session,
)
from app.security import (
    clear_auth_cookie,
    create_access_token,
    hash_password,
    hash_token,
    set_auth_cookie,
    verify_password,
)
from app.validators import validate_password_strength

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=LoginResponse, dependencies=[Depends(auth_rate_limit)])
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(
            joinedload(User.role),
            joinedload(User.club_head_profile).joinedload(ClubHead.club),
            joinedload(User.admin_profile),
        )
        .filter(User.email == email)
        .first()
    )

    if not user or not verify_password(payload.password, user.password_hash):
        log_activity(
            db,
            action="auth.login_failed",
            entity_type="user",
            summary=f"Failed login attempt for {email}",
            details={"email": email, "expected_role": payload.expected_role},
            request=request,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if payload.expected_role and user.role.name != payload.expected_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account does not have access to the selected portal.",
        )

    if not user.is_activated:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has not been activated yet. Please use the activation link sent to your email.",
        )

    if not user.is_active or user.is_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is suspended or inactive. Please contact the administrator.",
        )

    if user.role.name == RoleName.CLUB_HEAD.value:
        if not user.club_head_profile or not user.club_head_profile.club:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No club is currently assigned to this Club Head account.",
            )
        if not user.club_head_profile.club.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your club is currently deactivated. Please contact an administrator.",
            )

    user.last_login_at = datetime.now(timezone.utc)
    token = create_access_token(
        subject_user_id=user.id,
        role=user.role.name,
        token_version=user.token_version,
    )
    set_auth_cookie(response, token)

    log_activity(
        db,
        actor=user,
        action="auth.login_success",
        entity_type="user",
        entity_id=user.id,
        summary=f"{user.email} logged in as {user.role.name}",
        request=request,
    )
    db.commit()

    return LoginResponse(access_token=token, user=serialize_user_session(user))


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Increment token_version so all existing JWTs for this user are revoked immediately
    current_user.token_version += 1
    clear_auth_cookie(response)
    log_activity(
        db,
        actor=current_user,
        action="auth.logout",
        entity_type="user",
        entity_id=current_user.id,
        summary=f"{current_user.email} logged out",
        request=request,
    )
    db.commit()
    return {"message": "Logged out successfully."}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return serialize_user_session(current_user)


@router.post("/activate-account", dependencies=[Depends(auth_rate_limit)])
def activate_account(
    payload: ActivateAccountRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    validate_password_strength(payload.password)
    digest = hash_token(payload.token.strip())

    record = (
        db.query(AccountToken)
        .options(joinedload(AccountToken.user).joinedload(User.role))
        .filter(
            AccountToken.token_hash == digest,
            AccountToken.purpose == TokenPurpose.ACCOUNT_ACTIVATION,
        )
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or unrecognized activation link.",
        )
    if record.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This activation link has already been used.",
        )

    now = datetime.now(timezone.utc)
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This activation link has expired. Please contact the administrator for a new link.",
        )

    user = record.user
    user.password_hash = hash_password(payload.password)
    user.is_activated = True
    user.is_active = True
    user.token_version += 1
    record.used_at = now

    log_activity(
        db,
        actor=user,
        action="auth.account_activated",
        entity_type="user",
        entity_id=user.id,
        summary=f"Account activated for {user.email}",
        request=request,
    )
    db.commit()
    return {
        "message": "Your account has been activated! You can now log in with your new password.",
        "email": user.email,
        "role": user.role.name if user.role else "",
    }


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    validate_password_strength(payload.new_password)
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    current_user.password_hash = hash_password(payload.new_password)
    current_user.token_version += 1
    # Issue a fresh cookie so the user stays signed in smoothly
    new_token = create_access_token(
        subject_user_id=current_user.id,
        role=current_user.role.name,
        token_version=current_user.token_version,
    )
    set_auth_cookie(response, new_token)

    log_activity(
        db,
        actor=current_user,
        action="auth.password_changed",
        entity_type="user",
        entity_id=current_user.id,
        summary=f"Password updated for {current_user.email}",
        request=request,
    )
    db.commit()
    return {"message": "Password updated successfully.", "access_token": new_token}

