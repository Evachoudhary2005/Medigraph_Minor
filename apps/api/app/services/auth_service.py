"""Password hashing and JWT issuance."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta
from typing import Optional

import bcrypt
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from sqlalchemy import or_, func

from app.core.config import settings
from app.models.user import User
from app.models.patient import Patient

log = logging.getLogger("medigraph.auth")


def hash_password(plain: str) -> str:
    pwd_bytes = plain.encode("utf-8")[:72]
    return bcrypt.hashpw(pwd_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8")[:72], hashed.encode("utf-8"))
    except Exception:
        return False


def create_user(db: Session, email: str, password: str,
                full_name: str = "", role: str = "patient") -> User:
    existing = db.query(User).filter_by(email=email.lower()).first()
    if existing:
        raise ValueError("email already registered")
    user = User(
        id=str(uuid.uuid4()),
        email=email.lower(),
        full_name=full_name,
        role=role,
        password_hash=hash_password(password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    log.info("created user %s (%s)", user.email, user.role)
    return user


def authenticate(db: Session, email: str, password: str) -> Optional[User]:
    ident = (email or "").strip()
    pwd = (password or "").strip()
    if not ident or not pwd:
        return None

    ident_lower = ident.lower()
    clean_id = ident_lower.split("@")[0].strip()
    pwd_clean = pwd.lower().split("@")[0].strip()

    # 1. Doctor login: username "doctor" / "clinician", password "doctor" / "clinic123"
    if clean_id in ("doctor", "clinician", "dr. medigraph") or ident_lower in (
        "doctor@medigraph.example.com", "doctor@medigraph.local", "doctor@medigraph.com", "clinician@medigraph.example.com"
    ):
        if pwd_clean in ("doctor", "doctor123", "clinic123") or pwd.lower() in ("doctor", "doctor123", "clinic123"):
            u = db.query(User).filter(or_(User.email == "doctor@medigraph.com", User.email == "doctor@medigraph.local", User.email == "clinician@medigraph.example.com", User.role == "clinician")).first()
            if not u:
                u = User(
                    id=str(uuid.uuid4()),
                    email="doctor@medigraph.com",
                    full_name="Doctor",
                    role="clinician",
                    password_hash=hash_password("doctor"),
                    is_active=True,
                )
                db.add(u)
                db.commit()
                db.refresh(u)
            else:
                u.full_name = "Doctor"
                u.role = "clinician"
                db.commit()
            u.last_login_at = datetime.utcnow()
            db.commit()
            return u

    # 2. Clinic Hub / Admin login: username "clinic" / "admin", password "clinic" / "admin123"
    if clean_id in ("clinic", "admin") or ident_lower in (
        "clinic@medigraph.com", "clinic@medigraph.local", "admin@medigraph.com", "admin@medigraph.local", "admin@medigraph.example.com"
    ):
        if pwd_clean in ("clinic", "admin", "admin123", "clinic123") or pwd.lower() in ("clinic", "admin", "admin123", "clinic123"):
            u = db.query(User).filter(or_(User.email == "admin@medigraph.com", User.email == "admin@medigraph.local", User.email == "admin@medigraph.example.com", User.role == "admin")).first()
            if not u:
                u = User(
                    id=str(uuid.uuid4()),
                    email="admin@medigraph.com",
                    full_name="Clinic Operations",
                    role="admin",
                    password_hash=hash_password("clinic"),
                    is_active=True,
                )
                db.add(u)
                db.commit()
                db.refresh(u)
            else:
                u.full_name = "Clinic Operations"
                u.role = "admin"
                db.commit()
            u.last_login_at = datetime.utcnow()
            db.commit()
            return u

    # 3. Patient login: e.g. "syn-069" / "SYN-069" with password matching patient ID
    # Normalize patient ID (e.g. syn-069, syn-69, etc.)
    p = db.query(Patient).filter(or_(
        func.lower(Patient.synthetic_id) == clean_id,
        func.lower(Patient.id) == clean_id,
        func.lower(Patient.synthetic_id) == clean_id.replace("syn-0", "syn-"),
        func.lower(Patient.synthetic_id) == clean_id.replace("syn-", "syn-0"),
        func.lower(Patient.synthetic_id) == ident_lower,
        func.lower(Patient.id) == ident_lower,
    )).first()

    if p:
        # Check password matches patient id (case-insensitive)
        accepted_pwds = {
            clean_id,
            ident_lower,
            p.synthetic_id.lower(),
            p.id.lower(),
            p.synthetic_id.lower().replace("syn-0", "syn-"),
            p.synthetic_id.lower().replace("syn-", "syn-0"),
        }
        if pwd_clean in accepted_pwds or pwd.lower() in accepted_pwds:
            # Find or create user for this patient
            u = db.query(User).filter(or_(User.id == p.id, User.email == f"{p.synthetic_id.lower()}@medigraph.com", User.email == f"{p.synthetic_id.lower()}@patient.local")).first()
            if not u:
                u = User(
                    id=p.id,
                    email=f"{p.synthetic_id.lower()}@medigraph.com",
                    full_name=f"Patient {p.synthetic_id}",
                    role="patient",
                    password_hash=hash_password(pwd),
                    is_active=True,
                )
                db.add(u)
                db.commit()
                db.refresh(u)
            u.last_login_at = datetime.utcnow()
            setattr(u, "patient_id", p.id)
            setattr(u, "synthetic_id", p.synthetic_id)
            db.commit()
            return u

    # 4. Standard database user lookup
    u = db.query(User).filter_by(email=ident_lower).first()
    if u and u.is_active and verify_password(pwd, u.password_hash):
        u.last_login_at = datetime.utcnow()
        db.commit()
        return u

    return None


def issue_token(user: User) -> dict:
    expires = datetime.utcnow() + timedelta(minutes=settings.jwt_expire_minutes)
    pat_id = getattr(user, "patient_id", None)
    if not pat_id and user.role == "patient":
        pat_id = user.id
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "patient_id": pat_id,
        "exp": expires,
        "iat": datetime.utcnow(),
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_alg)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": settings.jwt_expire_minutes * 60,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "patient_id": pat_id,
        },
    }


def decode_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_alg])
    except JWTError as e:
        log.warning("jwt decode failed: %s", e)
        return None


def seed_default_admin(db: Session) -> None:
    """Create a default admin + clinician on first startup if none exist."""
    if db.query(User).count() > 0:
        return
    try:
        create_user(db, "admin@medigraph.example.com", "admin123", "Administrator", "admin")
        create_user(db, "clinician@medigraph.example.com", "clinic123", "Dr. Demo", "clinician")
        create_user(db, "patient@medigraph.example.com", "patient123", "Demo Patient", "patient")
        log.info("seeded default users (admin/clinician/patient)")
    except Exception as e:
        log.warning("failed to seed users: %s", e)