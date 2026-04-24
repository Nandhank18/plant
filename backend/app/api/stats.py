from fastapi import APIRouter
import logging

from app.services.prediction_service import prediction_service

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Statistics"])


@router.get("/stats")
def get_stats():
    try:
        data = prediction_service.get_stats()

        top_disease = None
        if data.get("top_diseases"):
            top_disease = data["top_diseases"][0].get("disease")

        return {
            "total_scans": data.get("total_predictions", 0),
            "top_disease": top_disease,
            "avg_confidence": None
        }

    except Exception as e:
        logger.error(f"Stats error: {e}")

        return {
            "total_scans": 0,
            "top_disease": None,
            "avg_confidence": None
        }


@router.get("/history")
def get_history():
    try:
        history = prediction_service.get_user_history(user_id=None)

        return {"history": history}

    except Exception as e:
        logger.error(f"History error: {e}")
        return {"history": []}