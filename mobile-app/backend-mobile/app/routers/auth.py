import re

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user_id
from app.models import SessionToken, User
from app.schemas import AuthRequest
from app.security import (
    generate_salt,
    generate_session_token,
    get_session_expiry,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", status_code=201)
def register(body: AuthRequest, db: Session = Depends(get_db)):
    username = body.username.strip()
    if not re.match(r"^\w+$", username):
        raise HTTPException(status_code=400, detail="Username may only contain letters, numbers and underscores")

    existing = db.scalar(select(User).where(User.username == username))
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")

    salt = generate_salt()
    user = User(
        username=username,
        password_hash=hash_password(body.password, salt),
        salt=salt,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = generate_session_token()
    session = SessionToken(token=token, user_id=user.id, expires_at=get_session_expiry())
    db.add(session)
    db.commit()

    return {"token": token, "username": user.username, "user_id": user.id}


@router.post("/login")
def login(body: AuthRequest, db: Session = Depends(get_db)):
    username = body.username.strip()
    user = db.scalar(select(User).where(User.username == username))

    dummy_salt = "0" * 32
    dummy_hash = hash_password("dummy", dummy_salt)

    if user:
        valid = verify_password(body.password, user.salt, user.password_hash)
    else:
        verify_password(body.password, dummy_salt, dummy_hash)
        valid = False

    if not valid or not user:
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = generate_session_token()
    session = SessionToken(token=token, user_id=user.id, expires_at=get_session_expiry())
    db.add(session)
    db.commit()

    return {"token": token, "username": user.username, "user_id": user.id}


@router.post("/logout")
def logout(
    current_user_id: int = Depends(get_current_user_id),
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")

    token = authorization[7:]
    session = db.get(SessionToken, token)
    if session and session.user_id == current_user_id:
        db.delete(session)
        db.commit()

    return {"logged_out": True}


@router.get("/me")
def me(current_user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    user = db.get(User, current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"id": user.id, "username": user.username, "created_at": user.created_at.isoformat()}
