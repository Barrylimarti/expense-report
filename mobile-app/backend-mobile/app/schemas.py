from datetime import date
from typing import Optional

from pydantic import BaseModel, Field


class AuthRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=6, max_length=128)


class AuthResponse(BaseModel):
    token: str
    username: str
    user_id: int


class SplitwiseKeyRequest(BaseModel):
    api_key: str


class SplitwiseOwnUserRequest(BaseModel):
    own_user_id: Optional[int] = None


class SplitwiseShareItem(BaseModel):
    user_id: Optional[int] = None
    email: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    paid_share: str
    owed_share: str


class ExpenseCreate(BaseModel):
    date: date
    amount: float = Field(gt=0)
    type: str = Field(min_length=1, max_length=50)
    split_count: int = Field(default=1, ge=1, le=50)
    personal_share: Optional[float] = None
    split_title: Optional[str] = Field(default=None, max_length=80)
    description: Optional[str] = Field(default=None, max_length=120)

    splitwise_sync: bool = False
    splitwise_group_id: Optional[int] = None
    splitwise_split_equally: bool = False
    splitwise_shares: Optional[list[SplitwiseShareItem]] = None


class ExpenseOut(BaseModel):
    id: int
    user_id: int
    date: date
    amount: float
    type: str
    split_count: int
    personal_amount: float
    amount_to_receive: float
    description: Optional[str] = None
    splitwise_expense_id: Optional[int] = None


class UserOut(BaseModel):
    id: int
    username: str
