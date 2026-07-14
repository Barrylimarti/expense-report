from datetime import datetime
from tempfile import NamedTemporaryFile
import os

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import extract, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user_id
from app.models import Expense, User
from app.schemas import ExpenseCreate
from app.services.splitwise import splitwise_request

router = APIRouter(prefix="/expenses", tags=["expenses"])

MONTH_RANGE_ERROR = "month must be 1-12"
MY_SHARE_LABEL = "My Share (Rs)"
TO_RECEIVE_LABEL = "To Receive (Rs)"


def serialize_expense(expense: Expense) -> dict:
    return {
        "id": expense.id,
        "user_id": expense.user_id,
        "date": expense.date.isoformat(),
        "amount": float(expense.amount),
        "type": expense.type,
        "split_count": expense.split_count,
        "personal_amount": float(expense.personal_amount),
        "amount_to_receive": float(expense.amount_to_receive),
        "description": expense.description,
        "splitwise_expense_id": expense.splitwise_expense_id,
        "created_at": expense.created_at.isoformat() if expense.created_at else None,
    }


@router.get("")
def get_expenses(
    year: int | None = Query(default=None),
    month: int | None = Query(default=None),
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    query = select(Expense).where(Expense.user_id == current_user_id)

    if year is not None:
        query = query.where(extract('year', Expense.date) == year)
    if month is not None:
        if not (1 <= month <= 12):
            raise HTTPException(status_code=400, detail=MONTH_RANGE_ERROR)
        query = query.where(extract('month', Expense.date) == month)

    expenses = db.scalars(query.order_by(Expense.date, Expense.id)).all()
    return [serialize_expense(e) for e in expenses]


@router.get("/daily-summary")
def daily_summary(
    year: int = Query(...),
    month: int = Query(...),
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    if not (1 <= month <= 12):
        raise HTTPException(status_code=400, detail=MONTH_RANGE_ERROR)

    rows = db.execute(
        select(
            Expense.date.label("date"),
            func.count(Expense.id).label("count"),
            func.sum(Expense.amount).label("total_amount"),
            func.sum(Expense.personal_amount).label("total_personal"),
            func.sum(Expense.amount_to_receive).label("total_to_receive"),
        )
        .where(
            Expense.user_id == current_user_id,
            extract('year', Expense.date) == year,
            extract('month', Expense.date) == month,
        )
        .group_by(Expense.date)
        .order_by(Expense.date)
    ).all()

    return [
        {
            "date": str(row.date)[:10],  # safe for date and datetime objects
            "count": int(row.count),
            "total_amount": float(row.total_amount or 0),
            "total_personal": float(row.total_personal or 0),
            "total_to_receive": float(row.total_to_receive or 0),
        }
        for row in rows
    ]


@router.get("/monthly-summary")
def monthly_summary(
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    year_col = extract('year', Expense.date).label("year")
    month_col = extract('month', Expense.date).label("month")

    rows = db.execute(
        select(
            year_col,
            month_col,
            func.count(Expense.id).label("count"),
            func.sum(Expense.amount).label("total_amount"),
            func.sum(Expense.personal_amount).label("total_personal"),
            func.sum(Expense.amount_to_receive).label("total_to_receive"),
        )
        .where(Expense.user_id == current_user_id)
        .group_by(year_col, month_col)
        .order_by(year_col, month_col)
    ).all()

    return [
        {
            "month": f"{int(row.year):04d}-{int(row.month):02d}",
            "count": int(row.count),
            "total_amount": float(row.total_amount or 0),
            "total_personal": float(row.total_personal or 0),
            "total_to_receive": float(row.total_to_receive or 0),
        }
        for row in rows
    ]


@router.post("", status_code=201)
async def create_expense(
    expense: ExpenseCreate,
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    expense_type = expense.type.strip()
    if not expense_type:
        raise HTTPException(status_code=400, detail="type is required")

    split = 1 if expense_type == "Investment" else expense.split_count
    if expense.personal_share is not None and expense_type != "Investment":
        personal_amount = round(expense.personal_share, 2)
    else:
        personal_amount = round(expense.amount / split, 2)
    amount_to_receive = round(expense.amount - personal_amount, 2)

    splitwise_expense_id = None
    if expense.splitwise_sync:
        user = db.get(User, current_user_id)
        if not user or not user.splitwise_api_key:
            raise HTTPException(status_code=400, detail="Splitwise is not connected")

        description = expense.split_title or expense.description or expense.type
        cost_str = f"{expense.amount:.2f}"
        date_iso = f"{expense.date.isoformat()}T00:00:00Z"

        if expense.splitwise_split_equally and expense.splitwise_group_id:
            sw_payload = {
                "cost": cost_str,
                "description": description,
                "date": date_iso,
                "group_id": expense.splitwise_group_id,
                "split_equally": True,
                "currency_code": "INR",
            }
        elif expense.splitwise_shares:
            sw_payload = {
                "cost": cost_str,
                "description": description,
                "date": date_iso,
                "currency_code": "INR",
            }
            if expense.splitwise_group_id is not None:
                sw_payload["group_id"] = expense.splitwise_group_id

            sw_current_user_id = None
            if any(s.user_id is None for s in expense.splitwise_shares):
                me_resp = await splitwise_request("GET", "/get_current_user", user.splitwise_api_key)
                if me_resp.is_success:
                    sw_current_user_id = me_resp.json().get("user", {}).get("id")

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
            raise HTTPException(
                status_code=400,
                detail="splitwise_sync requires equal group split or manual shares",
            )

        resp = await splitwise_request("POST", "/create_expense", user.splitwise_api_key, json_body=sw_payload)
        if resp.status_code == 401:
            raise HTTPException(status_code=401, detail="Splitwise API key is invalid or expired")
        if not resp.is_success:
            raise HTTPException(status_code=502, detail=f"Splitwise returned {resp.status_code}: {resp.text}")

        sw_data = resp.json()
        sw_errors = sw_data.get("errors", {})
        if (isinstance(sw_errors, dict) and sw_errors) or (isinstance(sw_errors, list) and sw_errors):
            raise HTTPException(status_code=422, detail=f"Splitwise rejected the expense: {sw_errors}")

        sw_expenses = sw_data.get("expenses", [])
        if sw_expenses:
            splitwise_expense_id = sw_expenses[0].get("id")

    db_expense = Expense(
        user_id=current_user_id,
        date=expense.date,
        amount=float(expense.amount),
        type=expense_type,
        split_count=split,
        personal_amount=personal_amount,
        amount_to_receive=amount_to_receive,
        description=expense.description,
        splitwise_expense_id=splitwise_expense_id,
    )
    db.add(db_expense)
    db.commit()
    db.refresh(db_expense)

    result = serialize_expense(db_expense)
    if splitwise_expense_id:
        result["splitwise_synced"] = True
    return result


@router.delete("/{expense_id}")
async def delete_expense(
    expense_id: int,
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    expense = db.scalar(select(Expense).where(Expense.id == expense_id, Expense.user_id == current_user_id))
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")

    sw_warning = None
    if expense.splitwise_expense_id:
        user = db.get(User, current_user_id)
        if user and user.splitwise_api_key:
            try:
                resp = await splitwise_request(
                    "POST",
                    f"/delete_expense/{expense.splitwise_expense_id}",
                    user.splitwise_api_key,
                )
                if not resp.is_success:
                    sw_warning = f"Deleted locally but Splitwise deletion failed (HTTP {resp.status_code})"
            except Exception:
                sw_warning = "Deleted locally but could not reach Splitwise"

    db.delete(expense)
    db.commit()

    response = {"deleted": True}
    if sw_warning:
        response["warning"] = sw_warning
    return response


@router.get("/export/{year}/{month}")
def export_excel(
    year: int,
    month: int,
    background_tasks: BackgroundTasks,
    current_user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    if not (1 <= month <= 12):
        raise HTTPException(status_code=400, detail=MONTH_RANGE_ERROR)

    expenses = db.scalars(
        select(Expense)
        .where(
            Expense.user_id == current_user_id,
            extract('year', Expense.date) == year,
            extract('month', Expense.date) == month,
        )
        .order_by(Expense.date, Expense.id)
    ).all()

    daily = db.execute(
        select(
            Expense.date.label("date"),
            func.count(Expense.id).label("count"),
            func.sum(Expense.amount).label("total_amount"),
            func.sum(Expense.personal_amount).label("total_personal"),
            func.sum(Expense.amount_to_receive).label("total_to_receive"),
        )
        .where(
            Expense.user_id == current_user_id,
            extract('year', Expense.date) == year,
            extract('month', Expense.date) == month,
        )
        .group_by(Expense.date)
        .order_by(Expense.date)
    ).all()

    categories = db.execute(
        select(
            Expense.type.label("type"),
            func.count(Expense.id).label("count"),
            func.sum(Expense.amount).label("total_amount"),
            func.sum(Expense.personal_amount).label("total_personal"),
            func.sum(Expense.amount_to_receive).label("total_to_receive"),
        )
        .where(
            Expense.user_id == current_user_id,
            extract('year', Expense.date) == year,
            extract('month', Expense.date) == month,
        )
        .group_by(Expense.type)
        .order_by(func.sum(Expense.amount).desc())
    ).all()

    user = db.get(User, current_user_id)
    username = user.username if user else "user"

    month_label = datetime(year, month, 1).strftime("%B %Y")
    wb = Workbook()

    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=10)
    total_fill = PatternFill(start_color="DBEAFE", end_color="DBEAFE", fill_type="solid")
    total_font = Font(bold=True, size=10)
    title_font = Font(bold=True, size=13, color="1E3A8A")
    center = Alignment(horizontal="center", vertical="center")

    def write_title(ws, text: str):
        ws.cell(1, 1, text).font = title_font
        ws.append([])

    def write_headers(ws, row_number: int, headers: list[str]):
        for col_index, title in enumerate(headers, 1):
            cell = ws.cell(row_number, col_index, title)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = center

    def write_total_row(ws, row_number: int, values: list):
        for col_index, value in enumerate(values, 1):
            cell = ws.cell(row_number, col_index, value)
            cell.fill = total_fill
            cell.font = total_font

    def set_widths(ws, widths: list[int]):
        for idx, width in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(idx)].width = width

    ws1 = wb.active
    ws1.title = "All Expenses"
    write_title(ws1, f"Expense Report - {month_label} ({username})")
    write_headers(ws1, 3, ["Date", "Type", "Amount (Rs)", "Split", MY_SHARE_LABEL, TO_RECEIVE_LABEL, "Description"])
    for row in expenses:
        ws1.append(
            [
                row.date.isoformat(),
                row.type,
                round(float(row.amount), 2),
                f"1 of {row.split_count}",
                round(float(row.personal_amount), 2),
                round(float(row.amount_to_receive), 2),
                row.description or "",
            ]
        )
    tr1 = 3 + len(expenses) + 1
    write_total_row(
        ws1,
        tr1,
        [
            "TOTAL",
            "",
            round(sum(float(e.amount) for e in expenses), 2),
            "",
            round(sum(float(e.personal_amount) for e in expenses), 2),
            round(sum(float(e.amount_to_receive) for e in expenses), 2),
            "",
        ],
    )
    set_widths(ws1, [14, 14, 14, 10, 14, 16, 34])

    ws2 = wb.create_sheet("Daily Summary")
    write_title(ws2, f"Daily Summary - {month_label} ({username})")
    write_headers(ws2, 3, ["Date", "Transactions", "Total Spent (Rs)", MY_SHARE_LABEL, TO_RECEIVE_LABEL])
    for row in daily:
        ws2.append(
            [
                row.date.isoformat(),
                int(row.count),
                round(float(row.total_amount or 0), 2),
                round(float(row.total_personal or 0), 2),
                round(float(row.total_to_receive or 0), 2),
            ]
        )
    tr2 = 3 + len(daily) + 1
    write_total_row(
        ws2,
        tr2,
        [
            "TOTAL",
            sum(int(r.count) for r in daily),
            round(sum(float(r.total_amount or 0) for r in daily), 2),
            round(sum(float(r.total_personal or 0) for r in daily), 2),
            round(sum(float(r.total_to_receive or 0) for r in daily), 2),
        ],
    )
    set_widths(ws2, [14, 14, 18, 16, 16])

    ws3 = wb.create_sheet("By Category")
    write_title(ws3, f"Category Summary - {month_label} ({username})")
    write_headers(ws3, 3, ["Category", "Count", "Total Spent (Rs)", MY_SHARE_LABEL, TO_RECEIVE_LABEL])
    for row in categories:
        ws3.append(
            [
                row.type,
                int(row.count),
                round(float(row.total_amount or 0), 2),
                round(float(row.total_personal or 0), 2),
                round(float(row.total_to_receive or 0), 2),
            ]
        )
    tr3 = 3 + len(categories) + 1
    write_total_row(
        ws3,
        tr3,
        [
            "TOTAL",
            sum(int(r.count) for r in categories),
            round(sum(float(r.total_amount or 0) for r in categories), 2),
            round(sum(float(r.total_personal or 0) for r in categories), 2),
            round(sum(float(r.total_to_receive or 0) for r in categories), 2),
        ],
    )
    set_widths(ws3, [14, 10, 18, 16, 16])

    tmp = NamedTemporaryFile(delete=False, suffix=".xlsx", prefix=f"expenses_{username}_{year}_{month:02d}_")
    wb.save(tmp.name)
    tmp.close()

    filename = f"expenses_{username}_{year}_{month:02d}.xlsx"
    background_tasks.add_task(os.unlink, tmp.name)
    return FileResponse(
        tmp.name,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=filename,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
