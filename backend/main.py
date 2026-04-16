from fastapi import FastAPI, HTTPException, Query, BackgroundTasks, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import Optional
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

app = FastAPI(title="Expense Report Generator")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:5174", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = os.path.join(os.path.dirname(__file__), "expenses.db")
EXPENSE_TYPES = ["Grocery", "Travel", "Food", "Dineout", "Shopping", "Extra", "Investment"]
SESSION_DAYS = 7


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
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    """)

    cols = {r[1] for r in conn.execute("PRAGMA table_info(expenses)").fetchall()}
    if "user_id" not in cols:
        conn.execute("ALTER TABLE expenses ADD COLUMN user_id INTEGER")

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


class ExpenseCreate(BaseModel):
    date: str
    amount: float
    type: str
    split_count: int = 1
    description: Optional[str] = None


@app.get("/")
def root():
    return {"status": "ok", "message": "Expense Report API"}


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
def create_expense(expense: ExpenseCreate, user_id: int = Depends(get_current_user)):
    if expense.type not in EXPENSE_TYPES:
        raise HTTPException(400, f"type must be one of: {', '.join(EXPENSE_TYPES)}")
    if expense.amount <= 0:
        raise HTTPException(400, "amount must be greater than 0")
    if not (1 <= expense.split_count <= 50):
        raise HTTPException(400, "split_count must be between 1 and 50")
    try:
        datetime.strptime(expense.date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(400, "date must be in YYYY-MM-DD format")

    split = 1 if expense.type == "Investment" else expense.split_count
    personal_amount = round(expense.amount / split, 2)
    amount_to_receive = round(expense.amount - personal_amount, 2)

    conn = get_db()
    cur = conn.execute(
        """INSERT INTO expenses
           (user_id, date, amount, type, split_count, personal_amount, amount_to_receive, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (user_id, expense.date, expense.amount, expense.type, split,
         personal_amount, amount_to_receive, expense.description),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM expenses WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


@app.delete("/expenses/{expense_id}")
def delete_expense(expense_id: int, user_id: int = Depends(get_current_user)):
    conn = get_db()
    row = conn.execute(
        "SELECT id FROM expenses WHERE id = ? AND user_id = ?", (expense_id, user_id)
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Expense not found")
    conn.execute("DELETE FROM expenses WHERE id = ? AND user_id = ?", (expense_id, user_id))
    conn.commit()
    conn.close()
    return {"deleted": True}
