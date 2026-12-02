"""CBIR Image Gallery - Flask application factory."""
import logging
import sys

from flask import Flask, jsonify
from sqlalchemy import event
from sqlalchemy.engine import Engine
from werkzeug.exceptions import HTTPException

from config import Config

from .extensions import db, jwt, limiter, migrate


def create_app(config_object=Config) -> Flask:
    app = Flask(__name__)
    app.config.from_object(config_object)
    logging.basicConfig(stream=sys.stdout, level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    for sub in ("uploads", "processed", "features"):
        (app.config["DATA_DIR"] / sub).mkdir(parents=True, exist_ok=True)

    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    limiter.init_app(app)

    from . import models  # noqa: F401  (register tables for migrations)
    from .cli import register_cli
    from .routes import build_blueprint

    app.register_blueprint(build_blueprint())
    register_cli(app)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.errorhandler(Exception)
    def handle_error(exc):
        if isinstance(exc, HTTPException):
            return jsonify(message=exc.description), exc.code
        app.logger.exception("Unhandled error")
        return jsonify(message="Internal server error"), 500

    @jwt.unauthorized_loader
    def _missing(reason):
        return jsonify(message="Authentication required", detail=reason), 401

    @jwt.invalid_token_loader
    def _invalid(reason):
        return jsonify(message="Invalid token", detail=reason), 401

    @jwt.expired_token_loader
    def _expired(h, p):
        return jsonify(message="Token expired"), 401

    return app


@event.listens_for(Engine, "connect")
def _sqlite_fk(dbapi_conn, _):
    """SQLite ignores foreign keys unless enabled (tests / local dev)."""
    if dbapi_conn.__class__.__module__.startswith("sqlite3"):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()
