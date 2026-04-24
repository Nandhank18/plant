from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
import logging

from app.core.config import settings
from app.core.security import create_access_token
from app.services.user_service import user_service
from app.schemas.user import Token, User, UserCreate

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login", response_model=Token)
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    try:
        user = user_service.authenticate(
            form_data.username,
            form_data.password
        )

        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email or password",
                headers={"WWW-Authenticate": "Bearer"},
            )

        access_token_expires = timedelta(
            minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
        )

        access_token = create_access_token(
            subject=user["email"],
            expires_delta=access_token_expires
        )

        logger.info(f"🔐 Login success: {user['email']}")

        return {
            "access_token": access_token,
            "token_type": "bearer"
        }

    except HTTPException:
        raise
    except Exception:
        logger.exception("Login failed")
        raise HTTPException(500, "Internal server error")


@router.post("/signup", response_model=User)
async def signup(user_in: UserCreate):
    try:
        existing = user_service.get_by_email(user_in.email)

        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User already exists"
            )

        user = user_service.create(user_in)

        logger.info(f"👤 User created: {user_in.email}")

        return user

    except HTTPException:
        raise
    except Exception:
        logger.exception("Signup failed")
        raise HTTPException(500, "Internal server error")