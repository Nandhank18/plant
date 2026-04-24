from typing import Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


# ─────────────────────────────────────────────
# BASE USER
# ─────────────────────────────────────────────
class UserBase(BaseModel):
    email: Optional[EmailStr] = None
    full_name: Optional[str] = Field(default=None, max_length=100)
    is_active: bool = True


# ─────────────────────────────────────────────
# CREATE USER
# ─────────────────────────────────────────────
class UserCreate(UserBase):
    email: EmailStr
    password: str = Field(min_length=6, max_length=100)

    # ✅ Strong password validation
    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str):
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")

        if " " in v:
            raise ValueError("Password cannot contain spaces")

        return v


# ─────────────────────────────────────────────
# UPDATE USER
# ─────────────────────────────────────────────
class UserUpdate(UserBase):
    password: Optional[str] = Field(default=None, min_length=6, max_length=100)


# ─────────────────────────────────────────────
# RESPONSE USER
# ─────────────────────────────────────────────
class User(UserBase):
    id: str

    class Config:
        from_attributes = True  # supports ORM / Mongo


# ─────────────────────────────────────────────
# TOKEN RESPONSE
# ─────────────────────────────────────────────
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ─────────────────────────────────────────────
# TOKEN PAYLOAD
# ─────────────────────────────────────────────
class TokenPayload(BaseModel):
    sub: Optional[str] = None
    exp: Optional[int] = None
    type: Optional[str] = None