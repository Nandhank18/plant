import os
import json
import logging
import threading
import numpy as np
from datetime import datetime
from typing import List, Dict, Any, Optional

import tensorflow as tf
from tensorflow.keras.preprocessing import image
from tensorflow.keras.applications.mobilenet_v2 import preprocess_input
from fastapi.concurrency import run_in_threadpool

from app.core.config import settings
from app.db.mongo import mongo_db

logger = logging.getLogger(__name__)

# ─────────────────────────────────────────────
# ML CONSTANTS & SINGLETON STATE
# ─────────────────────────────────────────────
IMG_SIZE = (128, 128)
_model = None
_model_lock = threading.Lock()
_class_names = None


class PredictionService:
    def __init__(self):
        self.db_name = settings.DATABASE_NAME

    def _get_collection(self):
        return mongo_db.db["predictions"]

    def _get_class_names(self) -> List[str]:
        global _class_names
        if _class_names is not None:
            return _class_names
        
        try:
            if os.path.exists(settings.CLASS_PATH):
                with open(settings.CLASS_PATH, "r") as f:
                    _class_names = json.load(f)
                logger.info(f"✅ Loaded {len(_class_names)} classes")
            else:
                logger.error(f"❌ Classes file missing at {settings.CLASS_PATH}")
                _class_names = []
        except Exception as e:
            logger.exception("Failed to load class names")
            _class_names = []
        return _class_names

    def _get_model(self):
        global _model
        if _model is not None:
            return _model

        with _model_lock:
            if _model is not None:
                return _model

            try:
                if not os.path.exists(settings.MODEL_PATH):
                    logger.error(f"❌ Model file missing: {settings.MODEL_PATH}")
                    return None

                logger.info(f"🔥 Loading Model: {settings.MODEL_PATH}")
                _model = tf.keras.models.load_model(settings.MODEL_PATH)
                
                # Warmup
                dummy = np.zeros((1, *IMG_SIZE, 3), dtype="float32")
                _model.predict(dummy, verbose=0)
                logger.info("⚡ Model ready (warmup complete)")
                
            except Exception as e:
                logger.exception("❌ Model loading failed")
                _model = None
        
        return _model

    def _preprocess(self, img_path: str):
        try:
            img = image.load_img(img_path, target_size=IMG_SIZE)
            img = image.img_to_array(img)
            img = np.expand_dims(img, axis=0)
            img = preprocess_input(img)
            return img
        except Exception as e:
            logger.error(f"❌ Preprocessing failed: {e}")
            return None

    def _run_inference(self, img_path: str) -> Dict[str, Any]:
        model = self._get_model()
        if model is None:
            return {"error": "Model not initialized"}

        x = self._preprocess(img_path)
        if x is None:
            return {"error": "Invalid image"}

        try:
            class_names = self._get_class_names()
            preds = model.predict(x, verbose=0)[0]
            
            idx = int(np.argmax(preds))
            confidence = float(preds[idx] * 100)
            
            # Top 3
            top3_idx = preds.argsort()[-3:][::-1]
            top3 = []
            for i in top3_idx:
                name = class_names[i] if i < len(class_names) else "Unknown"
                conf = float(preds[i] * 100)
                top3.append({"name": name, "conf": round(conf, 2)})

            return {
                "disease": class_names[idx] if idx < len(class_names) else "Unknown",
                "confidence": round(confidence, 2),
                "top3": top3
            }
        except Exception as e:
            logger.exception("Inference error")
            return {"error": str(e)}

    # ✅ MAIN API METHOD
    async def create_prediction(self, img_path: str, user_id: Optional[str] = None) -> Dict[str, Any]:
        try:
            # Run inference in threadpool (non-blocking)
            result = await run_in_threadpool(self._run_inference, img_path)

            if "error" in result:
                return result

            # Save to DB
            prediction_record = {
                "user_id": user_id,
                "disease": result["disease"],
                "confidence": result["confidence"],
                "top3": result["top3"],
                "timestamp": datetime.utcnow(),
                "img_path": os.path.basename(img_path)
            }
            
            try:
                self._get_collection().insert_one(prediction_record)
            except Exception as e:
                logger.error(f"DB Error: {e}")

            return result

        except Exception as e:
            logger.exception("Prediction service error")
            return {"error": "Internal service error"}

    def get_user_history(self, user_id: str, limit: int = 10) -> List[Dict[str, Any]]:
        try:
            cursor = self._get_collection().find({"user_id": user_id}, {"_id": 0}).sort("timestamp", -1).limit(limit)
            return list(cursor)
        except Exception:
            return []

    def get_stats(self) -> Dict[str, Any]:
        try:
            total = self._get_collection().count_documents({})
            pipeline = [
                {"$group": {"_id": "$disease", "count": {"$sum": 1}}},
                {"$sort": {"count": -1}},
                {"$limit": 5}
            ]
            top_diseases = list(self._get_collection().aggregate(pipeline))
            return {
                "total_predictions": total,
                "top_diseases": [{"disease": d["_id"], "count": d["count"]} for d in top_diseases]
            }
        except Exception:
            return {"total_predictions": 0, "top_diseases": []}


prediction_service = PredictionService()