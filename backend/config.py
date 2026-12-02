"""Application configuration (environment variables, see .env.example)."""
import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent
load_dotenv(PROJECT_DIR / ".env")


class Config:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-jwt-secret-change-me-please-32bytes!")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_EXPIRES_HOURS", "12")))
    JWT_TOKEN_LOCATION = ["headers", "query_string"]
    JWT_QUERY_STRING_NAME = "token"
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'dev.db'}")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    DATA_DIR = Path(os.getenv("DATA_DIR", PROJECT_DIR / "data")).resolve()
    FEATURES_DIR = Path(os.getenv("FEATURES_DIR", DATA_DIR / "features")).resolve()
    DATASET_ROOT = Path(os.getenv("DATASET_ROOT", DATA_DIR / "dataset")).resolve()
    EVALUATION_DIR = Path(os.getenv("EVALUATION_DIR", PROJECT_DIR / "experiments" / "results")).resolve()
    MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_REQUEST_MB", "100")) * 1024 * 1024
    ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "bmp", "webp"}
    MAX_IMAGE_PIXELS = 50_000_000
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173")
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    SMTP_HOST = os.getenv("SMTP_HOST", "")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", ""))
    PASSWORD_RESET_MINUTES = int(os.getenv("PASSWORD_RESET_MINUTES", "15"))
    PROPAGATE_EXCEPTIONS = True
    JSON_SORT_KEYS = False
