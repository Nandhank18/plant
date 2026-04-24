from pymongo import MongoClient
from pymongo.errors import ConnectionFailure
from app.core.config import settings
import certifi
import logging

logger = logging.getLogger(__name__)


class MongoDB:
    def __init__(self):
        self.client: MongoClient = None
        self.db = None

    def connect(self):
        """
        Establish MongoDB connection with proper safety.
        """

        if self.client is not None:
            return  # already connected

        try:
            logger.info("🔌 Connecting to MongoDB...")

            # ✅ Handle local vs cloud automatically
            if settings.MONGO_URI.startswith("mongodb+srv://"):
                # Cloud MongoDB (Atlas)
                self.client = MongoClient(
                    settings.MONGO_URI,
                    tls=True,
                    tlsCAFile=certifi.where(),
                    serverSelectionTimeoutMS=5000
                )
            else:
                # Local MongoDB
                self.client = MongoClient(
                    settings.MONGO_URI,
                    serverSelectionTimeoutMS=5000
                )

            # ✅ Force connection test
            self.client.admin.command("ping")

            self.db = self.client[settings.DATABASE_NAME]

            # ✅ Ensure Indexing
            self.db["predictions"].create_index([("user_id", 1), ("timestamp", -1)])
            self.db["users"].create_index("email", unique=True)

            logger.info(f"✅ MongoDB connected: {settings.DATABASE_NAME}")

        except ConnectionFailure as e:
            logger.error(f"❌ MongoDB connection failed: {e}")
            self.client = None
            self.db = None
            raise

        except Exception as e:
            logger.exception("❌ Unexpected MongoDB error")
            self.client = None
            self.db = None
            raise

    def close(self):
        """
        Close MongoDB connection safely.
        """
        if self.client:
            try:
                self.client.close()
                logger.info("🔌 MongoDB connection closed")
            except Exception as e:
                logger.warning(f"Error closing MongoDB: {e}")
            finally:
                self.client = None
                self.db = None


# Singleton instance
mongo_db = MongoDB()


def get_db():
    """
    Safe DB getter with auto-reconnect.
    """
    if mongo_db.db is None:
        try:
            mongo_db.connect()
        except Exception as e:
            logger.error("❌ Database unavailable")
            raise RuntimeError("Database connection failed")

    return mongo_db.db