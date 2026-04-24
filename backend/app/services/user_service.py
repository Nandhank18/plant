import logging
from typing import Optional, Dict, Any

from app.db.mongo import get_db
from app.schemas.user import UserCreate
from app.core.security import get_password_hash, verify_password

logger = logging.getLogger(__name__)


class UserService:

    def get_collection(self):
        db = get_db()
        return db["users"]

    # ─────────────────────────────────────────────
    # GET USER BY EMAIL
    # ─────────────────────────────────────────────
    def get_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        try:
            email = email.lower()
            user = self.get_collection().find_one({"email": email})

            if user:
                user["id"] = str(user["_id"])
                user.pop("_id", None)
                user.pop("hashed_password", None)  # remove sensitive data

            return user

        except Exception as e:
            logger.error(f"Error fetching user: {e}")
            return None

    # ─────────────────────────────────────────────
    # CREATE USER
    # ─────────────────────────────────────────────
    def create(self, user_in: UserCreate) -> Dict[str, Any]:
        try:
            collection = self.get_collection()

            email = user_in.email.lower()

            # Check duplicate
            if collection.find_one({"email": email}):
                raise ValueError("User already exists")

            user_data = {
                "email": email,
                "hashed_password": get_password_hash(user_in.password),
                "full_name": user_in.full_name,
                "is_active": True
            }

            result = collection.insert_one(user_data)

            logger.info(f"👤 User created: {email}")

            return {
                "id": str(result.inserted_id),
                "email": email,
                "full_name": user_in.full_name,
                "is_active": True
            }

        except ValueError as ve:
            raise ve

        except Exception as e:
            logger.exception("User creation failed")
            raise RuntimeError("Failed to create user")

    # ─────────────────────────────────────────────
    # AUTHENTICATE USER
    # ─────────────────────────────────────────────
    def authenticate(self, email: str, password: str) -> Optional[Dict[str, Any]]:
        try:
            email = email.lower()

            user = self.get_collection().find_one({"email": email})

            if not user:
                return None

            if not verify_password(password, user["hashed_password"]):
                return None

            logger.info(f"🔐 Auth success: {email}")

            return {
                "email": user["email"],
                "id": str(user["_id"]),
                "full_name": user.get("full_name"),
                "is_active": user.get("is_active", True)
            }

        except Exception as e:
            logger.error(f"Auth error: {e}")
            return None


# Singleton
user_service = UserService()