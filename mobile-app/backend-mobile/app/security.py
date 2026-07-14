import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from app.config import get_settings

settings = get_settings()


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000
    ).hex()


def verify_password(password: str, salt: str, password_hash: str) -> bool:
    return secrets.compare_digest(hash_password(password, salt), password_hash)


def generate_salt() -> str:
    return secrets.token_hex(16)


def generate_session_token() -> str:
    return secrets.token_hex(32)


def get_session_expiry() -> datetime:
    return (datetime.now(timezone.utc) + timedelta(days=settings.session_days)).replace(tzinfo=None)
