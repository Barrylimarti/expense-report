import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.deps import get_current_user_id
from app.models import OAuthState, User
from app.schemas import SplitwiseKeyRequest, SplitwiseOwnUserRequest
from app.services.splitwise import splitwise_request

settings = get_settings()

router = APIRouter(prefix="/splitwise", tags=["splitwise"])

SPLITWISE_AUTHORIZE_URL = "https://secure.splitwise.com/oauth/authorize"
SPLITWISE_TOKEN_URL = "https://secure.splitwise.com/oauth/token"
USER_NOT_FOUND = "User not found"


def utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def get_splitwise_user_payload(raw: dict) -> dict:
    return {
        "id": raw.get("id"),
        "first_name": raw.get("first_name"),
        "last_name": raw.get("last_name"),
        "email": raw.get("email"),
    }


@router.get("/oauth/config")
def splitwise_oauth_config():
    return {"oauth_enabled": bool(settings.splitwise_client_id and settings.splitwise_client_secret)}


@router.post("/oauth/authorize-url")
def splitwise_oauth_authorize_url(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    if not settings.splitwise_client_id or not settings.splitwise_client_secret:
        raise HTTPException(
            status_code=503,
            detail="Splitwise OAuth is not configured on this server",
        )

    db.query(OAuthState).filter(OAuthState.expires_at < utcnow_naive()).delete()

    state = secrets.token_urlsafe(32)
    oauth_state = OAuthState(
        state=state,
        user_id=current_user_id,
        expires_at=utcnow_naive() + timedelta(minutes=10),
    )
    db.add(oauth_state)
    db.commit()

    params = {
        "client_id": settings.splitwise_client_id,
        "redirect_uri": settings.splitwise_redirect_uri,
        "response_type": "code",
        "state": state,
    }

    return {"url": f"{SPLITWISE_AUTHORIZE_URL}?{urlencode(params)}"}


@router.get("/oauth/callback")
async def splitwise_oauth_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    def redirect_to_mobile(**params: str):
        query = urlencode(params)
        base = settings.frontend_mobile_url.rstrip("/")
        connector = "&" if "?" in base else "?"
        return RedirectResponse(url=f"{base}{connector}{query}", status_code=302)

    if error:
        return redirect_to_mobile(sw_error=error)
    if not code or not state:
        return redirect_to_mobile(sw_error="missing_params")

    state_row = db.get(OAuthState, state)
    if not state_row:
        return redirect_to_mobile(sw_error="invalid_state")
    if state_row.expires_at < utcnow_naive():
        db.delete(state_row)
        db.commit()
        return redirect_to_mobile(sw_error="state_expired")

    user_id = state_row.user_id
    db.delete(state_row)
    db.commit()

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            token_resp = await client.post(
                SPLITWISE_TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": settings.splitwise_redirect_uri,
                    "client_id": settings.splitwise_client_id,
                    "client_secret": settings.splitwise_client_secret,
                },
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
    except Exception:
        return redirect_to_mobile(sw_error="token_exchange_failed", sw_detail="exception")

    if not token_resp.is_success:
        return redirect_to_mobile(sw_error="token_exchange_failed", sw_detail=str(token_resp.status_code))

    access_token = token_resp.json().get("access_token")
    if not access_token:
        return redirect_to_mobile(sw_error="no_access_token")

    user = db.get(User, user_id)
    if user:
        user.splitwise_api_key = access_token
        db.commit()

    return redirect_to_mobile(sw_connected="true")


@router.post("/connect")
async def splitwise_connect(
    body: SplitwiseKeyRequest,
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    api_key = body.api_key.strip()
    if not api_key:
        raise HTTPException(status_code=400, detail="api_key is required")

    resp = await splitwise_request("GET", "/get_current_user", api_key)
    if resp.status_code == 401:
        raise HTTPException(status_code=401, detail="Invalid Splitwise API key")
    if not resp.is_success:
        raise HTTPException(status_code=502, detail=f"Splitwise returned {resp.status_code}")

    user = db.get(User, current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail=USER_NOT_FOUND)

    user.splitwise_api_key = api_key
    db.commit()

    sw_user = resp.json().get("user", {})
    return {"connected": True, "splitwise_user": get_splitwise_user_payload(sw_user)}


@router.delete("/connect")
def splitwise_disconnect(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.get(User, current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail=USER_NOT_FOUND)

    user.splitwise_api_key = None
    user.splitwise_own_user_id = None
    db.commit()

    return {"connected": False}


@router.get("/status")
async def splitwise_status(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.get(User, current_user_id)
    if not user or not user.splitwise_api_key:
        return {"connected": False}

    try:
        resp = await splitwise_request("GET", "/get_current_user", user.splitwise_api_key)
    except Exception:
        return {"connected": False, "error": "unreachable"}

    if not resp.is_success:
        return {"connected": False}

    sw_user = resp.json().get("user", {})
    return {
        "connected": True,
        "own_user_id": user.splitwise_own_user_id,
        "splitwise_user": get_splitwise_user_payload(sw_user),
    }


@router.post("/set-own-user")
def splitwise_set_own_user(
    body: SplitwiseOwnUserRequest,
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.get(User, current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail=USER_NOT_FOUND)

    user.splitwise_own_user_id = body.own_user_id
    db.commit()

    return {"own_user_id": body.own_user_id}


@router.get("/friends")
async def splitwise_friends(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.get(User, current_user_id)
    if not user or not user.splitwise_api_key:
        raise HTTPException(status_code=400, detail="Splitwise is not connected")

    resp = await splitwise_request("GET", "/get_friends", user.splitwise_api_key)
    if resp.status_code == 401:
        raise HTTPException(status_code=401, detail="Splitwise API key is invalid or expired")
    if not resp.is_success:
        raise HTTPException(status_code=502, detail=f"Splitwise returned {resp.status_code}")

    friends = resp.json().get("friends", [])
    return [get_splitwise_user_payload(friend) for friend in friends]


@router.get("/groups")
async def splitwise_groups(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    user = db.get(User, current_user_id)
    if not user or not user.splitwise_api_key:
        raise HTTPException(status_code=400, detail="Splitwise is not connected")

    resp = await splitwise_request("GET", "/get_groups", user.splitwise_api_key)
    if resp.status_code == 401:
        raise HTTPException(status_code=401, detail="Splitwise API key is invalid or expired")
    if not resp.is_success:
        raise HTTPException(status_code=502, detail=f"Splitwise returned {resp.status_code}")

    groups = resp.json().get("groups", [])
    return [
        {
            "id": group.get("id"),
            "name": group.get("name"),
            "members": [
                get_splitwise_user_payload(member)
                for member in (group.get("members") or [])
            ],
        }
        for group in groups
        if group.get("id") != 0
    ]
