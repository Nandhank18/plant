from fastapi import APIRouter, UploadFile, File, HTTPException, status, Depends
import os
import uuid
import shutil
import logging
from app.services.prediction_service import prediction_service
from app.api.deps import get_current_user
from app.schemas.user import User

router = APIRouter(tags=["Predictions"])

# Config
UPLOAD_DIR = "uploads"
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB

os.makedirs(UPLOAD_DIR, exist_ok=True)

logger = logging.getLogger(__name__)


@router.post("/predict")
async def predict_api(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user)
):
    """
    Upload an image and return plant disease prediction.
    """

    # ✅ 1. Validate content type
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only image files are allowed"
        )

    # ✅ 2. Validate file size (streaming)
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File too large (max 10MB)"
        )

    # Reset file pointer after reading
    file.file.seek(0)

    # ✅ 3. Secure filename
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in [".jpg", ".jpeg", ".png", ".webp"]:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type"
        )

    file_path = os.path.join(UPLOAD_DIR, f"{uuid.uuid4().hex}{ext}")

    try:
        # ✅ 4. Save file safely (stream)
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        logger.info(f"📥 File uploaded: {file_path}")

        # ✅ 5. Run prediction
        result = await prediction_service.create_prediction(
            img_path=file_path,
            user_id=current_user.email
        )

        if "error" in result:
            logger.error(f"Prediction error: {result['error']}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=result["error"]
            )

        logger.info(f"✅ Prediction success: {result.get('disease')}")

        return result

    except HTTPException:
        raise

    except Exception as e:
        logger.exception("Unexpected error during prediction")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error"
        )

    finally:
        # ✅ 6. Cleanup file
        if os.path.exists(file_path):
            try:
                os.remove(file_path)
                logger.info(f"🧹 File removed: {file_path}")
            except Exception:
                logger.warning("Failed to delete temp file")