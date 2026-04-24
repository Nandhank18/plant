from fastapi import APIRouter
from app.db.mongo import mongo_db
import logging

logger = logging.getLogger(__name__)

router = APIRouter()


@router.get("/health")
async def health_check():
    try:
        if mongo_db.db is None:
            return {
                "status": "ok",
                "db": "disconnected"
            }

        mongo_db.db.command("ping")

        return {
            "status": "ok",
            "db": "connected"
        }

    except Exception as e:
        logger.error(f"Health check failed: {e}")

        return {
            "status": "ok",
            "db": "disconnected"
        }