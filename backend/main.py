from fastapi import FastAPI, HTTPException, Query, BackgroundTasks, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timedelta
from openpyxl.utils import get_column_letter
import sqlite3
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import tempfile
import os
import hashlib
import secrets
import re
import httpx
from urllib.parse import urlencode
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))

app = FastAPI(title="Expense Report Generator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = os.path.join(os.path.dirname(__file__), "expenses.db")
EXPENSE_TYPES = ["Grocery", "Travel", "Food", "Dineout", "Shopping", "Extra", "Investment", "Bills", "Trip", "Rent"]
SESSION_DAYS = 7
SPLITWISE_BASE = "https://secure.splitwise.com/api/v3.0"

# ── Splitwise OAuth 2.0 config ─────────────────────────────────────────────
SPLITWISE_CLIENT_ID = os.getenv("SPLITWISE_CLIENT_ID", "")
SPLITWISE_CLIENT_SECRET = os.getenv("SPLITWISE_CLIENT_SECRET", "")
SPLITWISE_AUTHORIZE_URL = "https://secure.splitwise.com/oauth/authorize"
SPLITWISE_TOKEN_URL = "https://secure.splitwise.com/oauth/token"
SPLITWISE_REDIRECT_URI = os.getenv("SPLITWISE_REDIRECT_URI", "http://localhost:8000/splitwise/oauth/callback")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            splitwise_api_key TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            date TEXT NOT NULL,
            amount REAL NOT NULL,
            type TEXT NOT NULL,
            split_count INTEGER NOT NULL DEFAULT 1,
            personal_amount REAL NOT NULL,
            amount_to_receive REAL NOT NULL,
            description TEXT,
            splitwise_expense_id INTEGER,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    """)

    cols = {r[1] for r in conn.execute("PRAGMA table_info(expenses)").fetchall()}
    if "user_id" not in cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN user_id INTEGER")
    if "splitwise_expense_id" not in cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN splitwise_expense_id INTEGER")

    user_cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "splitwise_api_key" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN splitwise_api_key TEXT")
    if "splitwise_own_user_id" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN splitwise_own_user_id INTEGER")

    conn.execute("""
        CREATE TABLE IF NOT EXISTS oauth_states (
            state TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at TEXT NOT NULL
        )
    """)

    conn.commit()
    conn.close()


init_db()


def _hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000
    ).hex()


def _verify_password(password: str, salt: str, stored_hash: str) -> bool:
    return secrets.compare_digest(_hash_password(password, salt), stored_hash)


def _create_session(user_id: int) -> str:
    token = secrets.token_hex(32)
    expires_at = (datetime.utcnow() + timedelta(days=SESSION_DAYS)).isoformat()
    conn = get_db()
    conn.execute(
        "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
        (token, user_id, expires_at),
    )
    conn.commit()
    conn.close()
    return token


def get_current_user(authorization: Optional[str] = Header(None)) -> int:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization[7:]
    conn = get_db()
    row = conn.execute(
        "SELECT user_id, expires_at FROM sessions WHERE token = ?", (token,)
    ).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=401, detail="Invalid session")
    if datetime.fromisoformat(row["expires_at"]) < datetime.utcnow():
        raise HTTPException(status_code=401, detail="Session expired, please log in again")
    return row["user_id"]


class AuthRequest(BaseModel):
    username: str
    password: str


class SplitwiseKeyRequest(BaseModel):
    api_key: str


class SplitwiseOwnUserRequest(BaseModel):
    own_user_id: Optional[int] = None


class SplitwiseShareItem(BaseModel):
    user_id: Optional[int] = None
    email: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    paid_share: str   # decimal string e.g. "25.00"
    owed_share: str   # decimal string e.g. "12.50"


class ExpenseCreate(BaseModel):
    date: str
    amount: float
    type: str
    split_count: int = 1
    personal_share: Optional[float] = None  # when set, overrides amount/split_count for personal_amount
    split_title: Optional[str] = None  # used as the Splitwise expense title when syncing
    description: Optional[str] = None
    # Splitwise optional fields
    splitwise_sync: bool = False
    splitwise_group_id: Optional[int] = None
    splitwise_split_equally: bool = False
    splitwise_shares: Optional[List[SplitwiseShareItem]] = None


def _get_splitwise_key(user_id: int) -> Optional[str]:
    conn = get_db()
    row = conn.execute(
        "SELECT splitwise_api_key FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    conn.close()
    return row["splitwise_api_key"] if row else None


async def _splitwise_request(method: str, path: str, api_key: str, json_body: Optional[dict] = None, params: Optional[dict] = None):
    """Make an authenticated request to the Splitwise API."""
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    url = f"{SPLITWISE_BASE}{path}"
    async with httpx.AsyncClient(timeout=15.0) as client:
        if method == "GET":
            resp = await client.get(url, headers=headers, params=params)
        elif method == "POST":
            resp = await client.post(url, headers=headers, json=json_body)
        else:
            raise ValueError(f"Unsupported method: {method}")
    return resp


@app.get("/")
def root():
    return {"status": "ok", "message": "Expense Report API"}


# ── Splitwise integration ──────────────────────────────────────────────────

# ── OAuth 2.0 ──────────────────────────────────────────────────────────────

@app.get("/splitwise/oauth/config")
def splitwise_oauth_config():
    """Return whether Splitwise OAuth is configured on this server."""
    return {"oauth_enabled": bool(SPLITWISE_CLIENT_ID and SPLITWISE_CLIENT_SECRET)}


@app.get("/splitwise/debug")
def splitwise_debug():
    """Debug endpoint — shows current Splitwise config (secret redacted)."""
    return {
        "client_id": SPLITWISE_CLIENT_ID or "(empty — SPLITWISE_CLIENT_ID not set)",
        "client_secret_set": bool(SPLITWISE_CLIENT_SECRET),
        "redirect_uri": SPLITWISE_REDIRECT_URI,
        "frontend_url": FRONTEND_URL,
        "authorize_url": SPLITWISE_AUTHORIZE_URL,
        "token_url": SPLITWISE_TOKEN_URL,
        "env_file_path": os.path.join(os.path.dirname(__file__), ".env"),
        "env_file_exists": os.path.isfile(os.path.join(os.path.dirname(__file__), ".env")),
    }


@app.post("/splitwise/oauth/authorize-url")
async def splitwise_oauth_authorize_url(user_id: int = Depends(get_current_user)):
    """
    Generate and return the Splitwise OAuth authorization URL.
    Stores a short-lived state token linked to the current user to prevent CSRF.
    """
    if not SPLITWISE_CLIENT_ID or not SPLITWISE_CLIENT_SECRET:
        raise HTTPException(503, "Splitwise OAuth is not configured on this server. "
                                 "Set SPLITWISE_CLIENT_ID and SPLITWISE_CLIENT_SECRET env vars.")

    state = secrets.token_urlsafe(32)
    expires_at = (datetime.utcnow() + timedelta(minutes=10)).isoformat()

    conn = get_db()
    # Purge expired states
    conn.execute("DELETE FROM oauth_states WHERE expires_at < ?", (datetime.utcnow().isoformat(),))
    conn.execute(
        "INSERT INTO oauth_states (state, user_id, expires_at) VALUES (?, ?, ?)",
        (state, user_id, expires_at),
    )
    conn.commit()
    conn.close()

    params = {
        "client_id": SPLITWISE_CLIENT_ID,
        "redirect_uri": SPLITWISE_REDIRECT_URI,
        "response_type": "code",
        "state": state,
    }
    url = f"{SPLITWISE_AUTHORIZE_URL}?{urlencode(params)}"

    return {"url": url}


@app.get("/splitwise/oauth/callback")
async def splitwise_oauth_callback(
    code: Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    error: Optional[str] = Query(None),
):
    """
    Handles the redirect from Splitwise after the user authorizes.
    Exchanges the authorization code for an access token and saves it.
    Redirects the browser back to the frontend.
    """
    print(f"[SW callback] received — code={bool(code)} state={bool(state)} error={error}")

    def redirect_error(reason: str, detail: str = "") -> RedirectResponse:
        url = f"{FRONTEND_URL}?sw_error={reason}"
        if detail:
            url += f"&sw_detail={detail}"
        print(f"[SW callback] redirecting with error: {reason} ({detail})")
        return RedirectResponse(url=url, status_code=302)

    if error:
        return redirect_error(error)

    if not code or not state:
        return redirect_error("missing_params")

    # Validate state (CSRF protection)
    conn = get_db()
    row = conn.execute(
        "SELECT user_id, expires_at FROM oauth_states WHERE state = ?", (state,)
    ).fetchone()
    print(f"[SW callback] state lookup — found={row is not None}")

    if not row:
        conn.close()
        return redirect_error("invalid_state")

    if datetime.fromisoformat(row["expires_at"]) < datetime.utcnow():
        conn.execute("DELETE FROM oauth_states WHERE state = ?", (state,))
        conn.commit()
        conn.close()
        return redirect_error("state_expired")

    user_id = row["user_id"]
    print(f"[SW callback] state valid — user_id={user_id}")
    # Consume the state so it can't be replayed
    conn.execute("DELETE FROM oauth_states WHERE state = ?", (state,))
    conn.commit()
    conn.close()

    # Exchange authorization code for access token
    # Splitwise requires client_id and client_secret as POST body params (not HTTP Basic Auth)
    print(f"[SW callback] exchanging code — client_id={SPLITWISE_CLIENT_ID!r} redirect_uri={SPLITWISE_REDIRECT_URI!r}")
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.post(
                SPLITWISE_TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": SPLITWISE_REDIRECT_URI,
                    "client_id": SPLITWISE_CLIENT_ID,
                    "client_secret": SPLITWISE_CLIENT_SECRET,
                },
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
        print(f"[SW callback] token endpoint → {token_resp.status_code}: {token_resp.text[:300]}")
        if not token_resp.is_success:
            return redirect_error("token_exchange_failed", str(token_resp.status_code))
        token_data = token_resp.json()
    except Exception as exc:
        print(f"[SW callback] token exchange exception: {exc}")
        return redirect_error("token_exchange_failed", "exception")

    access_token = token_data.get("access_token")
    print(f"[SW callback] access_token present={bool(access_token)}")
    if not access_token:
        return redirect_error("no_access_token")

    # Persist the access token (reuses the existing splitwise_api_key column)
    conn = get_db()
    conn.execute(
        "UPDATE users SET splitwise_api_key = ? WHERE id = ?", (access_token, user_id)
    )
    conn.commit()
    conn.close()
    print(f"[SW callback] token saved for user_id={user_id} — redirecting to frontend")

    return RedirectResponse(url=f"{FRONTEND_URL}?sw_connected=true", status_code=302)


@app.post("/splitwise/connect")
async def splitwise_connect(body: SplitwiseKeyRequest, user_id: int = Depends(get_current_user)):
    """Save and verify a Splitwise API key for the current user."""
    api_key = body.api_key.strip()
    if not api_key:
        raise HTTPException(400, "api_key is required")
    # Verify the key by calling Splitwise
    try:
        resp = await _splitwise_request("GET", "/get_current_user", api_key)
    except httpx.RequestError as e:
        raise HTTPException(502, f"Could not reach Splitwise: {e}")
    if resp.status_code == 401:
        raise HTTPException(401, "Invalid Splitwise API key")
    if not resp.is_success:
        raise HTTPException(502, f"Splitwise returned {resp.status_code}")
    sw_user = resp.json().get("user", {})
    # Persist
    conn = get_db()
    conn.execute("UPDATE users SET splitwise_api_key = ? WHERE id = ?", (api_key, user_id))
    conn.commit()
    conn.close()
    return {
        "connected": True,
        "splitwise_user": {
            "id": sw_user.get("id"),
            "first_name": sw_user.get("first_name"),
            "last_name": sw_user.get("last_name"),
            "email": sw_user.get("email"),
        },
    }


@app.delete("/splitwise/connect")
def splitwise_disconnect(user_id: int = Depends(get_current_user)):
    """Remove Splitwise API key for the current user."""
    conn = get_db()
    conn.execute("UPDATE users SET splitwise_api_key = NULL WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()
    return {"connected": False}


@app.get("/splitwise/status")
async def splitwise_status(user_id: int = Depends(get_current_user)):
    """Return Splitwise connection status and current user info."""
    api_key = _get_splitwise_key(user_id)
    if not api_key:
        return {"connected": False}

    conn = get_db()
    user_row = conn.execute(
        "SELECT splitwise_own_user_id FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    own_user_id = user_row["splitwise_own_user_id"] if user_row else None
    conn.close()

    try:
        resp = await _splitwise_request("GET", "/get_current_user", api_key)
    except httpx.RequestError:
        return {"connected": False, "error": "unreachable"}
    if not resp.is_success:
        return {"connected": False}
    sw_user = resp.json().get("user", {})
    return {
        "connected": True,
        "own_user_id": own_user_id,
        "splitwise_user": {
            "id": sw_user.get("id"),
            "first_name": sw_user.get("first_name"),
            "last_name": sw_user.get("last_name"),
            "email": sw_user.get("email"),
        },
    }


@app.post("/splitwise/set-own-user")
def splitwise_set_own_user(
    body: SplitwiseOwnUserRequest,
    user_id: int = Depends(get_current_user),
):
    """Store which Splitwise user ID corresponds to this website user (the payer identity)."""
    conn = get_db()
    conn.execute(
        "UPDATE users SET splitwise_own_user_id = ? WHERE id = ?",
        (body.own_user_id, user_id),
    )
    conn.commit()
    conn.close()
    return {"own_user_id": body.own_user_id}


@app.get("/splitwise/friends")
async def splitwise_friends(user_id: int = Depends(get_current_user)):
    """Proxy: list current user's Splitwise friends."""
    api_key = _get_splitwise_key(user_id)
    if not api_key:
        raise HTTPException(400, "Splitwise is not connected")
    try:
        resp = await _splitwise_request("GET", "/get_friends", api_key)
    except httpx.RequestError as e:
        raise HTTPException(502, f"Could not reach Splitwise: {e}")
    if resp.status_code == 401:
        raise HTTPException(401, "Splitwise API key is invalid or expired")
    if not resp.is_success:
        raise HTTPException(502, f"Splitwise returned {resp.status_code}")
    friends = resp.json().get("friends", [])
    return [
        {
            "id": f.get("id"),
            "first_name": f.get("first_name"),
            "last_name": f.get("last_name"),
            "email": f.get("email"),
        }
        for f in friends
    ]


@app.get("/splitwise/groups")
async def splitwise_groups(user_id: int = Depends(get_current_user)):
    """Proxy: list current user's Splitwise groups."""
    api_key = _get_splitwise_key(user_id)
    if not api_key:
        raise HTTPException(400, "Splitwise is not connected")
    try:
        resp = await _splitwise_request("GET", "/get_groups", api_key)
    except httpx.RequestError as e:
        raise HTTPException(502, f"Could not reach Splitwise: {e}")
    if resp.status_code == 401:
        raise HTTPException(401, "Splitwise API key is invalid or expired")
    if not resp.is_success:
        raise HTTPException(502, f"Splitwise returned {resp.status_code}")
    groups = resp.json().get("groups", [])
    # Filter out the non-group (id=0) and return relevant fields
    return [
        {
            "id": g.get("id"),
            "name": g.get("name"),
            "members": [
                {
                    "id": m.get("id"),
                    "first_name": m.get("first_name"),
                    "last_name": m.get("last_name"),
                    "email": m.get("email"),
                }
                for m in (g.get("members") or [])
            ],
        }
        for g in groups
        if g.get("id") != 0
    ]


@app.post("/auth/register", status_code=201)
def register(body: AuthRequest):
    username = body.username.strip()
    if len(username) < 3:
        raise HTTPException(400, "Username must be at least 3 characters")
    if not re.match(r"^[a-zA-Z0-9_]+$", username):
        raise HTTPException(400, "Username may only contain letters, numbers and underscores")
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")

    salt = secrets.token_hex(16)
    pw_hash = _hash_password(body.password, salt)

    conn = get_db()
    try:
        cur = conn.execute(
            "INSERT INTO users (username, password_hash, salt) VALUES (?, ?, ?)",
            (username, pw_hash, salt),
        )
        conn.commit()
        user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(409, "Username already taken")
    conn.close()

    token = _create_session(user_id)
    return {"token": token, "username": username, "user_id": user_id}


@app.post("/auth/login")
def login(body: AuthRequest):
    conn = get_db()
    row = conn.execute(
        "SELECT id, username, password_hash, salt FROM users WHERE username = ?",
        (body.username.strip(),),
    ).fetchone()
    conn.close()

    dummy_salt = "0" * 32
    dummy_hash = _hash_password("dummy", dummy_salt)
    if row:
        valid = _verify_password(body.password, row["salt"], row["password_hash"])
    else:
        _verify_password(body.password, dummy_salt, dummy_hash)
        valid = False

    if not valid:
        raise HTTPException(401, "Invalid username or password")

    token = _create_session(row["id"])
    return {"token": token, "username": row["username"], "user_id": row["id"]}


@app.post("/auth/logout")
def logout(
    user_id: int = Depends(get_current_user),
    authorization: Optional[str] = Header(None),
):
    token = authorization[7:]
    conn = get_db()
    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    conn.commit()
    conn.close()
    return {"logged_out": True}


@app.get("/auth/me")
def me(user_id: int = Depends(get_current_user)):
    conn = get_db()
    row = conn.execute(
        "SELECT id, username, created_at FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    conn.close()
    if not row:
        raise HTTPException(404, "User not found")
    return dict(row)


@app.get("/expenses/daily-summary")
def daily_summary(
    year: int = Query(...),
    month: int = Query(...),
    user_id: int = Depends(get_current_user),
):
    if not (1 <= month <= 12):
        raise HTTPException(400, "month must be 1-12")
    conn = get_db()
    rows = conn.execute(
        """
        SELECT date,
               COUNT(*) as count,
               SUM(amount) as total_amount,
               SUM(personal_amount) as total_personal,
               SUM(amount_to_receive) as total_to_receive
        FROM expenses
        WHERE user_id = ? AND strftime('%Y', date) = ? AND strftime('%m', date) = ?
        GROUP BY date
        ORDER BY date
        """,
        (user_id, str(year), f"{month:02d}"),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/expenses/monthly-summary")
def monthly_summary(user_id: int = Depends(get_current_user)):
    conn = get_db()
    rows = conn.execute(
        """
        SELECT strftime('%Y-%m', date) as month,
               COUNT(*) as count,
               SUM(amount) as total_amount,
               SUM(personal_amount) as total_personal,
               SUM(amount_to_receive) as total_to_receive
        FROM expenses
        WHERE user_id = ?
        GROUP BY strftime('%Y-%m', date)
        ORDER BY month
        """,
        (user_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/expenses/export/{year}/{month}")
def export_excel(
    year: int,
    month: int,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(get_current_user),
):
    if not (1 <= month <= 12):
        raise HTTPException(400, "month must be 1-12")

    conn = get_db()
    expenses = conn.execute(
        "SELECT * FROM expenses WHERE user_id = ? AND strftime('%Y', date) = ? AND strftime('%m', date) = ? ORDER BY date, id",
        (user_id, str(year), f"{month:02d}"),
    ).fetchall()
    daily = conn.execute(
        """SELECT date, COUNT(*) as count,
                  SUM(amount) as total_amount,
                  SUM(personal_amount) as total_personal,
                  SUM(amount_to_receive) as total_to_receive
           FROM expenses
           WHERE user_id = ? AND strftime('%Y', date) = ? AND strftime('%m', date) = ?
           GROUP BY date ORDER BY date""",
        (user_id, str(year), f"{month:02d}"),
    ).fetchall()
    categories = conn.execute(
        """SELECT type, COUNT(*) as count,
                  SUM(amount) as total_amount,
                  SUM(personal_amount) as total_personal,
                  SUM(amount_to_receive) as total_to_receive
           FROM expenses
           WHERE user_id = ? AND strftime('%Y', date) = ? AND strftime('%m', date) = ?
           GROUP BY type ORDER BY total_amount DESC""",
        (user_id, str(year), f"{month:02d}"),
    ).fetchall()
    user = conn.execute("SELECT username FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    username = user["username"] if user else "user"

    month_label = datetime(year, month, 1).strftime("%B %Y")
    wb = openpyxl.Workbook()
    H_FILL = PatternFill(start_color="5B4FCF", end_color="5B4FCF", fill_type="solid")
    H_FONT = Font(color="FFFFFF", bold=True, size=10)
    T_FILL = PatternFill(start_color="EDE9FF", end_color="EDE9FF", fill_type="solid")
    T_FONT = Font(bold=True, size=10)
    TITLE_FONT = Font(bold=True, size=13, color="5B4FCF")
    CENTER = Alignment(horizontal="center", vertical="center")

    def write_title(ws, text):
        ws.cell(1, 1, text).font = TITLE_FONT
        ws.append([])

    def write_headers(ws, row, headers):
        for col, h in enumerate(headers, 1):
            c = ws.cell(row, col, h)
            c.fill = H_FILL
            c.font = H_FONT
            c.alignment = CENTER

    def write_total_row(ws, row, values):
        for col, val in enumerate(values, 1):
            c = ws.cell(row, col, val)
            c.fill = T_FILL
            c.font = T_FONT

    def set_widths(ws, widths):
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w

    ws1 = wb.active
    ws1.title = "All Expenses"
    write_title(ws1, f"Expense Report -- {month_label} ({username})")
    write_headers(ws1, 3, ["Date", "Type", "Amount (Rs)", "Split", "My Share (Rs)", "To Receive (Rs)", "Description"])
    for e in expenses:
        ws1.append([e["date"], e["type"], round(e["amount"], 2),
                    f'1 of {e["split_count"]}', round(e["personal_amount"], 2),
                    round(e["amount_to_receive"], 2), e["description"] or ""])
    tr1 = 3 + len(expenses) + 1
    write_total_row(ws1, tr1, ["TOTAL", "",
        round(sum(e["amount"] for e in expenses), 2), "",
        round(sum(e["personal_amount"] for e in expenses), 2),
        round(sum(e["amount_to_receive"] for e in expenses), 2), ""])
    set_widths(ws1, [14, 12, 14, 10, 14, 16, 32])

    ws2 = wb.create_sheet("Daily Summary")
    write_title(ws2, f"Daily Summary -- {month_label} ({username})")
    write_headers(ws2, 3, ["Date", "Transactions", "Total Spent (Rs)", "My Share (Rs)", "To Receive (Rs)"])
    for d in daily:
        ws2.append([d["date"], d["count"], round(d["total_amount"], 2),
                    round(d["total_personal"], 2), round(d["total_to_receive"], 2)])
    tr2 = 3 + len(daily) + 1
    write_total_row(ws2, tr2, ["TOTAL", sum(d["count"] for d in daily),
        round(sum(d["total_amount"] for d in daily), 2),
        round(sum(d["total_personal"] for d in daily), 2),
        round(sum(d["total_to_receive"] for d in daily), 2)])
    set_widths(ws2, [14, 14, 16, 16, 16])

    ws3 = wb.create_sheet("By Category")
    write_title(ws3, f"Category Summary -- {month_label} ({username})")
    write_headers(ws3, 3, ["Category", "Count", "Total Spent (Rs)", "My Share (Rs)", "To Receive (Rs)"])
    for c in categories:
        ws3.append([c["type"], c["count"], round(c["total_amount"], 2),
                    round(c["total_personal"], 2), round(c["total_to_receive"], 2)])
    tr3 = 3 + len(categories) + 1
    write_total_row(ws3, tr3, ["TOTAL", sum(c["count"] for c in categories),
        round(sum(c["total_amount"] for c in categories), 2),
        round(sum(c["total_personal"] for c in categories), 2),
        round(sum(c["total_to_receive"] for c in categories), 2)])
    set_widths(ws3, [14, 10, 16, 16, 16])

    tmp = tempfile.NamedTemporaryFile(
        delete=False, suffix=".xlsx",
        prefix=f"expenses_{username}_{year}_{month:02d}_"
    )
    wb.save(tmp.name)
    tmp.close()
    fname = f"expenses_{username}_{year}_{month:02d}.xlsx"
    background_tasks.add_task(os.unlink, tmp.name)
    return FileResponse(
        tmp.name,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=fname,
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.get("/expenses")
def get_expenses(
    year: int = Query(None),
    month: int = Query(None),
    user_id: int = Depends(get_current_user),
):
    conn = get_db()
    if year and month:
        rows = conn.execute(
            "SELECT * FROM expenses WHERE user_id = ? AND strftime('%Y', date) = ? AND strftime('%m', date) = ? ORDER BY date, id",
            (user_id, str(year), f"{month:02d}"),
        ).fetchall()
    elif year:
        rows = conn.execute(
            "SELECT * FROM expenses WHERE user_id = ? AND strftime('%Y', date) = ? ORDER BY date, id",
            (user_id, str(year)),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM expenses WHERE user_id = ? ORDER BY date, id", (user_id,)
        ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/expenses", status_code=201)
async def create_expense(expense: ExpenseCreate, user_id: int = Depends(get_current_user)):
    expense_type = expense.type.strip() if expense.type else ""
    if not expense_type:
        raise HTTPException(400, "type is required")
    if len(expense_type) > 50:
        raise HTTPException(400, "type must be 50 characters or fewer")
    if expense.amount <= 0:
        raise HTTPException(400, "amount must be greater than 0")
    if not (1 <= expense.split_count <= 50):
        raise HTTPException(400, "split_count must be between 1 and 50")
    try:
        datetime.strptime(expense.date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "date must be in YYYY-MM-DD format")

    split = 1 if expense_type == "Investment" else expense.split_count
    if expense.personal_share is not None and expense_type != "Investment":
        personal_amount = round(expense.personal_share, 2)
    else:
        personal_amount = round(expense.amount / split, 2)
    amount_to_receive = round(expense.amount - personal_amount, 2)

    # ── Optional Splitwise sync ────────────────────────────────────────────
    splitwise_expense_id = None
    if expense.splitwise_sync:
        api_key = _get_splitwise_key(user_id)
        if not api_key:
            raise HTTPException(400, "Splitwise is not connected. Save your API key first.")

        description = expense.split_title or expense.description or expense.type
        cost_str = f"{expense.amount:.2f}"
        date_iso = f"{expense.date}T00:00:00Z"

        if expense.splitwise_split_equally and expense.splitwise_group_id:
            # Equal group split
            sw_payload = {
                "cost": cost_str,
                "description": description,
                "date": date_iso,
                "group_id": expense.splitwise_group_id,
                "split_equally": True,
                "currency_code": "INR",
            }
        elif expense.splitwise_shares:
            # Manual shares split
            sw_payload = {
                "cost": cost_str,
                "description": description,
                "date": date_iso,
                "currency_code": "INR",
            }
            if expense.splitwise_group_id:
                sw_payload["group_id"] = expense.splitwise_group_id

            # Resolve current user's Splitwise ID for any share that has user_id=None
            sw_current_user_id = None
            if any(s.user_id is None for s in expense.splitwise_shares):
                try:
                    me_resp = await _splitwise_request("GET", "/get_current_user", api_key)
                    if me_resp.is_success:
                        sw_current_user_id = me_resp.json().get("user", {}).get("id")
                except Exception:
                    pass

            for idx, share in enumerate(expense.splitwise_shares):
                uid = share.user_id if share.user_id is not None else sw_current_user_id
                if uid:
                    sw_payload[f"users__{idx}__user_id"] = uid
                elif share.email:
                    sw_payload[f"users__{idx}__email"] = share.email
                    if share.first_name:
                        sw_payload[f"users__{idx}__first_name"] = share.first_name
                    if share.last_name:
                        sw_payload[f"users__{idx}__last_name"] = share.last_name
                sw_payload[f"users__{idx}__paid_share"] = share.paid_share
                sw_payload[f"users__{idx}__owed_share"] = share.owed_share
        else:
            raise HTTPException(400, "splitwise_sync requires either splitwise_split_equally+group_id or splitwise_shares")

        try:
            resp = await _splitwise_request("POST", "/create_expense", api_key, json_body=sw_payload)
        except httpx.RequestError as e:
            raise HTTPException(502, f"Could not reach Splitwise: {e}")

        if resp.status_code == 401:
            raise HTTPException(401, "Splitwise API key is invalid or expired")
        if not resp.is_success:
            raise HTTPException(502, f"Splitwise returned {resp.status_code}: {resp.text}")

        sw_data = resp.json()
        sw_errors = sw_data.get("errors", {})
        if sw_errors and (isinstance(sw_errors, dict) and sw_errors) or (isinstance(sw_errors, list) and sw_errors):
            raise HTTPException(422, f"Splitwise rejected the expense: {sw_errors}")

        sw_expenses = sw_data.get("expenses", [])
        if sw_expenses:
            splitwise_expense_id = sw_expenses[0].get("id")

    conn = get_db()
    cur = conn.execute(
        """INSERT INTO expenses
           (user_id, date, amount, type, split_count, personal_amount, amount_to_receive, description, splitwise_expense_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (user_id, expense.date, expense.amount, expense_type, split,
         personal_amount, amount_to_receive, expense.description, splitwise_expense_id),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM expenses WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    result = dict(row)
    if splitwise_expense_id:
        result["splitwise_synced"] = True
    return result


@app.delete("/expenses/{expense_id}")
async def delete_expense(expense_id: int, user_id: int = Depends(get_current_user)):
    conn = get_db()
    row = conn.execute(
        "SELECT id, splitwise_expense_id FROM expenses WHERE id = ? AND user_id = ?", (expense_id, user_id)
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Expense not found")

    splitwise_expense_id = row["splitwise_expense_id"]

    # Delete from Splitwise if this expense was synced there
    sw_warning = None
    if splitwise_expense_id:
        api_key = _get_splitwise_key(user_id)
        if api_key:
            try:
                resp = await _splitwise_request("POST", f"/delete_expense/{splitwise_expense_id}", api_key)
                if not resp.is_success:
                    sw_warning = f"Deleted locally but Splitwise deletion failed (HTTP {resp.status_code})"
            except httpx.RequestError:
                sw_warning = "Deleted locally but could not reach Splitwise to delete the expense"

    conn.execute("DELETE FROM expenses WHERE id = ? AND user_id = ?", (expense_id, user_id))
    conn.commit()
    conn.close()

    result = {"deleted": True}
    if sw_warning:
        result["warning"] = sw_warning
    return result
