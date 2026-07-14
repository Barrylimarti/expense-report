from fastapi import APIRouter

from app.database import check_database

router = APIRouter(tags=["health"])


@router.get("/")
def root():
    return {"status": "ok", "message": "Expense Report Mobile API"}


@router.get("/health")
def health():
    return {
        "status": "ok" if check_database() else "degraded",
        "database": "up" if check_database() else "down",
    }
