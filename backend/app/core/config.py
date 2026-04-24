# app/core/config.py
import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

# Define Base Directory (Plant/ root)
BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent

class Settings(BaseSettings):
    # API Metadata
    APP_NAME: str = "Plant Disease Detection AI"
    VERSION: str = "5.1.0"
    DEBUG: bool = False
    API_V1_STR: str = "/api/v1"

    # Security
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Database
    MONGO_URI: str
    DATABASE_NAME: str = "plant_ai"

    # ✅ DEPLOYED MODELS (Single Source of Truth)
    MODEL_DIR: Path = BASE_DIR / "backend" / "models"
    MODEL_PATH: str = str(MODEL_DIR / "plant_model_fast.h5")
    CLASS_PATH: str = str(MODEL_DIR / "classes.json")

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = ["*"]

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / "backend" / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

settings = Settings()