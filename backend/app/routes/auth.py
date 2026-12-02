import re
import hashlib
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from html import escape

from flask import current_app, request
from flask_jwt_extended import create_access_token, get_jwt_identity, jwt_required
from flask_restful import Resource
from werkzeug.security import check_password_hash, generate_password_hash

from app.extensions import db, limiter
from app.models import User
from app.utils.errors import fail

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def user_json(u: User) -> dict:
    return {"id": u.id, "username": u.username, "email": u.email, "created_at": u.created_at.isoformat()}


class Register(Resource):
    def post(self):
        d = request.get_json(silent=True) or {}
        username, email, pw = (d.get("username") or "").strip(), (d.get("email") or "").strip().lower(), d.get("password") or ""
        if not (3 <= len(username) <= 64) or not re.fullmatch(r"[\w.\-]+", username):
            fail(400, "Username: 3-64 characters (letters, digits, . _ -)")
        if not EMAIL_RE.match(email) or len(email) > 255:
            fail(400, "Invalid email")
        if len(pw) < 8:
            fail(400, "Password must contain at least 8 characters")
        if User.query.filter((User.username == username) | (User.email == email)).first():
            fail(409, "Username or email already used")
        u = User(username=username, email=email, password_hash=generate_password_hash(pw))
        db.session.add(u)
        db.session.commit()
        return {"user": user_json(u), "access_token": create_access_token(identity=str(u.id))}, 201


class Login(Resource):
    def post(self):
        d = request.get_json(silent=True) or {}
        ident, pw = (d.get("username") or d.get("email") or "").strip(), d.get("password") or ""
        u = User.query.filter((User.username == ident) | (User.email == ident.lower())).first()
        if not u or not check_password_hash(u.password_hash, pw):
            fail(401, "Invalid credentials")
        return {"user": user_json(u), "access_token": create_access_token(identity=str(u.id))}


class Me(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        u = db.session.get(User, int(get_jwt_identity()))
        if not u:
            fail(401, "Unknown user")
        return user_json(u)


def _send_reset_email(to_email: str, reset_url: str, expires_minutes: int) -> None:
    """Send the single-use password reset link using configured SMTP."""
    cfg = current_app.config
    required = ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM")
    missing = [key for key in required if not cfg.get(key)]
    if missing:
        raise RuntimeError("SMTP is not configured: " + ", ".join(missing))

    message = EmailMessage()
    message["Subject"] = "Reset your CBIR Image Gallery password"
    message["From"] = cfg["SMTP_FROM"]
    message["To"] = to_email
    message.set_content(
        "We received a request to reset your CBIR Image Gallery password.\\n\\n"
        f"Open this link within {expires_minutes} minutes to choose a new password:\\n"
        f"{reset_url}\\n\\n"
        "If you did not request this, you can ignore this email."
    )
    message.add_alternative(f"""<!doctype html>
<html><body style="font-family:Arial,sans-serif;background:#f5f7fb;padding:24px">
  <div style="max-width:520px;margin:auto;background:#fff;padding:32px;border-radius:12px">
    <h2 style="color:#172554">Reset your password</h2>
    <p>We received a request to reset your CBIR Image Gallery password.</p>
    <p>This link is valid for <strong>{expires_minutes} minutes</strong>.</p>
    <p><a href="{escape(reset_url, quote=True)}"
      style="display:inline-block;background:#4285F4;color:white;text-decoration:none;padding:12px 22px;border-radius:8px">Reset password</a></p>
    <p>If the button does not work, copy this link into your browser:</p>
    <p style="word-break:break-all"><a href="{escape(reset_url, quote=True)}">{escape(reset_url)}</a></p>
    <p style="color:#64748b;font-size:13px">If you did not request this, you can safely ignore this email.</p>
  </div>
</body></html>""", subtype="html")

    if int(cfg["SMTP_PORT"]) == 465:
        with smtplib.SMTP_SSL(cfg["SMTP_HOST"], cfg["SMTP_PORT"], context=ssl.create_default_context(), timeout=20) as server:
            server.login(cfg["SMTP_USER"], cfg["SMTP_PASSWORD"])
            server.send_message(message)
    else:
        with smtplib.SMTP(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=20) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
            server.login(cfg["SMTP_USER"], cfg["SMTP_PASSWORD"])
            server.send_message(message)


class ForgotPassword(Resource):
    @limiter.limit("5 per 15 minutes")
    def post(self):
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        if not EMAIL_RE.fullmatch(email) or len(email) > 255:
            fail(400, "Enter a valid email address.")

        # Identical response for known and unknown addresses prevents account enumeration.
        generic = {"message": "If an account exists for that email, a password reset link has been sent."}
        user = User.query.filter(db.func.lower(User.email) == email).first()
        if not user:
            return generic, 200

        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        expires_minutes = int(current_app.config["PASSWORD_RESET_MINUTES"])
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=expires_minutes)

        user.reset_token_hash = token_hash
        user.reset_token_expires_at = expires_at
        db.session.commit()

        reset_url = f"{current_app.config['FRONTEND_URL']}/reset-password/{raw_token}"
        try:
            _send_reset_email(user.email, reset_url, expires_minutes)
        except Exception:
            current_app.logger.exception("Password reset email delivery failed")
            # Do not leave a token active when the email could not be delivered.
            user.reset_token_hash = None
            user.reset_token_expires_at = None
            db.session.commit()
        return generic, 200


class ResetPassword(Resource):
    @limiter.limit("10 per 15 minutes")
    def post(self):
        data = request.get_json(silent=True) or {}
        token = (data.get("token") or "").strip()
        password = data.get("password") or ""
        if not token:
            fail(400, "Reset token is required.")
        if len(password) < 8:
            fail(400, "Password must contain at least 8 characters.")

        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        user = User.query.filter_by(reset_token_hash=token_hash).first()
        if not user or not user.reset_token_expires_at:
            fail(400, "Invalid or expired reset link.")

        expiry = user.reset_token_expires_at
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        if expiry <= datetime.now(timezone.utc):
            user.reset_token_hash = None
            user.reset_token_expires_at = None
            db.session.commit()
            fail(400, "Invalid or expired reset link.")

        changed = User.query.filter_by(reset_token_hash=token_hash).update(
            {
                User.password_hash: generate_password_hash(password),
                User.reset_token_hash: None,
                User.reset_token_expires_at: None,
            },
            synchronize_session=False,
        )
        if changed != 1:
            db.session.rollback()
            fail(400, "Invalid or expired reset link.")
        db.session.commit()
        return {"message": "Your password has been reset successfully."}, 200
