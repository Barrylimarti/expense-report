"""
Import Monthly Tracker.xlsx data for user 'rahul'.
Run: python3 import_tracker.py [--dry-run] [--password YOUR_PW]
"""
import openpyxl
import sqlite3
import hashlib
import secrets
import sys
import os
from datetime import datetime

XLSX_PATH = os.path.join(os.path.dirname(__file__), "../Monthly Tracker.xlsx")
DB_PATH   = os.path.join(os.path.dirname(__file__), "expenses.db")

DRY_RUN       = "--dry-run" in sys.argv
PW_ARG        = next((a for a in sys.argv if a.startswith("--password=")), None)
DEFAULT_PW    = PW_ARG.split("=", 1)[1] if PW_ARG else "rahul123"
USERNAME      = "rahul"

# Column indices in every sheet
CAT_COLS = {
    2: "Grocery",
    3: "Travel",
    4: "Food",        # "Food order" / "Food"
    5: "Dineout",    # "Dine out"
    6: "Shopping",
    7: "Extra",
}
SPLITWISE_COL  = 10   # present from July24 onwards
DAY_TOTAL_COL  = 9
NOTE_COL       = 8

INVESTMENT_KEYWORDS = {"invest", "nps", "mutual fund", "sip", "fd", "ppf", "elss"}


# ── helpers ───────────────────────────────────────────────────────────────────

def to_float(val):
    """Convert cell value to float, returning None for non-numeric / zero."""
    if val is None:
        return None
    if isinstance(val, str):
        val = val.strip()
        try:
            val = float(val.replace(",", ""))
        except ValueError:
            return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if f > 0 else None


def detect_split(value):
    """
    Try to detect if `value` is 1/N of a larger integer total.
    Returns (total_amount, split_count, personal_amount).
    Only fires when the fractional part clearly indicates a split.
    """
    frac = value % 1            # fractional part  e.g. 0.5, 0.3333…
    if frac < 0.005:            # effectively integer → no split
        return (value, 1, value)

    for n in [2, 3, 4, 5, 6, 8, 10]:
        total = value * n
        if abs(total - round(total)) < 0.02:   # total is (nearly) integer
            total_r = round(total, 2)
            return (total_r, n, round(value, 4))

    return (value, 1, value)    # fallback: no clean split


def distribute_remaining_sw(entries, remaining_sw):
    """
    Given a list of (cat, val) integer entries and remaining Splitwise,
    allocate to_receive to the largest entry first, then next, etc.
    Returns dict cat → to_receive.
    """
    result = {cat: 0.0 for cat, _ in entries}
    entries_sorted = sorted(entries, key=lambda x: x[1], reverse=True)
    rem = remaining_sw
    for cat, val in entries_sorted:
        if rem <= 0.01:
            break
        attr = min(float(val), rem)
        result[cat] = round(attr, 4)
        rem -= attr
    return result


def hash_pw(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()


# ── DB setup ──────────────────────────────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def ensure_user(conn):
    row = conn.execute("SELECT id FROM users WHERE username = ?", (USERNAME,)).fetchone()
    if row:
        print(f"[info] User '{USERNAME}' already exists (id={row['id']})")
        return row["id"]
    salt   = secrets.token_hex(16)
    pw_hash = hash_pw(DEFAULT_PW, salt)
    cur = conn.execute(
        "INSERT INTO users (username, password_hash, salt) VALUES (?, ?, ?)",
        (USERNAME, pw_hash, salt),
    )
    conn.commit()
    uid = cur.lastrowid
    print(f"[info] Created user '{USERNAME}' (id={uid})  password='{DEFAULT_PW}'")
    return uid


def clear_expenses(conn, user_id):
    n = conn.execute("SELECT COUNT(*) FROM expenses WHERE user_id = ?", (user_id,)).fetchone()[0]
    conn.execute("DELETE FROM expenses WHERE user_id = ?", (user_id,))
    conn.commit()
    print(f"[info] Cleared {n} existing expense rows for user_id={user_id}")


# ── import logic ──────────────────────────────────────────────────────────────

def process_sheet(ws, user_id, has_splitwise):
    """
    Yield dicts ready to INSERT into `expenses`.
    """
    for row in ws.iter_rows(min_row=2, values_only=True):
        # date cell ─────────────────────────────────────────────────────────
        date_val = row[0]
        if not isinstance(date_val, datetime):
            continue                         # skip header / summary rows
        date_str = date_val.strftime("%Y-%m-%d")

        note = str(row[NOTE_COL]).strip() if row[NOTE_COL] else ""

        # Read Splitwise for this day (July24+)
        sw_raw = to_float(row[SPLITWISE_COL]) if has_splitwise and len(row) > SPLITWISE_COL else None
        day_splitwise = sw_raw if sw_raw and sw_raw > 0 else 0.0

        # ── per-category entries ─────────────────────────────────────────
        fraction_entries  = []   # entries where split was fraction-detected
        integer_entries   = []   # entries with no detected fraction

        for col_idx, cat in CAT_COLS.items():
            raw = row[col_idx] if col_idx < len(row) else None
            val = to_float(raw)
            if val is None:
                continue

            total, split_n, personal = detect_split(val)
            is_fraction = (split_n > 1)

            # Investment type detection from note (only for Extra column)
            entry_type = cat
            if cat == "Extra" and note:
                note_low = note.lower()
                if any(kw in note_low for kw in INVESTMENT_KEYWORDS):
                    entry_type = "Investment"

            entry = {
                "user_id":          user_id,
                "date":             date_str,
                "amount":           round(total, 2),
                "type":             entry_type,
                "split_count":      split_n if entry_type != "Investment" else 1,
                "personal_amount":  round(personal, 2),
                "amount_to_receive": round(total - personal, 2),
                "description":      note if col_idx == 7 else None,  # note on Extra
            }

            if is_fraction:
                fraction_entries.append(entry)
            else:
                integer_entries.append((entry, cat, val))

        # ── distribute remaining Splitwise to integer entries ─────────────
        if day_splitwise > 0:
            frac_recv_sum = sum(e["amount_to_receive"] for e in fraction_entries)
            remaining_sw  = round(day_splitwise - frac_recv_sum, 4)

            if remaining_sw > 0.5:
                int_pairs = [(cat, val) for (_, cat, val) in integer_entries]
                sw_alloc  = distribute_remaining_sw(int_pairs, remaining_sw)
                adjusted  = []
                for (entry, cat, val) in integer_entries:
                    attr = sw_alloc.get(cat, 0.0)
                    if attr > 0:
                        entry = dict(entry)      # copy
                        entry["amount_to_receive"] = round(attr, 2)
                        entry["personal_amount"]    = round(val - attr, 2)
                        # split_count: estimate from to_receive ratio
                        if entry["amount_to_receive"] > 0 and entry["personal_amount"] > 0:
                            ratio = entry["amount_to_receive"] / entry["amount"]
                            for n in [2, 3, 4]:
                                if abs(ratio - (n-1)/n) < 0.05:
                                    entry["split_count"] = n
                                    break
                    adjusted.append(entry)
                integer_entries_out = adjusted
            else:
                integer_entries_out = [e for (e, _, _) in integer_entries]
        else:
            integer_entries_out = [e for (e, _, _) in integer_entries]

        yield from fraction_entries
        yield from integer_entries_out


def run_import():
    wb   = openpyxl.load_workbook(XLSX_PATH, data_only=True)
    conn = get_db()
    user_id = ensure_user(conn)

    if not DRY_RUN:
        clear_expenses(conn, user_id)

    SPLITWISE_SHEETS = {
        "July24", "Aug24", "Sep24", "Oct24", "Nov24", "Dec24",
        "Jan25", "Feb25", "Mar25", "April25", "May25", "June25",
        "July25", "Aug25", "Sep25", "Oct25", "Nov25", "Dec25",
        "Jan26", "Feb26", "March26", "April26",
    }

    total_rows   = 0
    month_counts = {}

    for sn in wb.sheetnames:
        ws           = wb[sn]
        has_splitwise = sn in SPLITWISE_SHEETS
        rows_this     = []

        for entry in process_sheet(ws, user_id, has_splitwise):
            rows_this.append(entry)

        if rows_this:
            ym = rows_this[0]["date"][:7]
            month_counts[ym] = month_counts.get(ym, 0) + len(rows_this)
            total_rows += len(rows_this)

            if not DRY_RUN:
                conn.executemany(
                    """INSERT INTO expenses
                       (user_id, date, amount, type, split_count,
                        personal_amount, amount_to_receive, description)
                       VALUES (:user_id, :date, :amount, :type, :split_count,
                               :personal_amount, :amount_to_receive, :description)""",
                    rows_this,
                )
                conn.commit()

        print(f"  {sn:12s}  →  {len(rows_this):3d} transactions")

    print(f"\n{'[DRY RUN] ' if DRY_RUN else ''}Imported {total_rows} transactions across {len(month_counts)} months.")
    print("\nMonth-wise transaction counts:")
    for ym in sorted(month_counts):
        print(f"  {ym}  {month_counts[ym]:3d}")

    conn.close()


if __name__ == "__main__":
    run_import()
