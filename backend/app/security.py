"""Login, tokens, role checks and rate limiting.

Demo accounts only: the passwords are shown on the login page. A real deployment
would use an identity provider.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
from collections import defaultdict, deque

import jwt
from fastapi import Depends, HTTPException, Request

_ACCOUNTS = [
    ("USR-001", "Standard User", "user@voiceguard.demo", "User", "Employee / Recipient", "user123"),
    ("USR-002", "Security Analyst", "analyst@voiceguard.demo", "Security Analyst", "Security Team",
     "analyst123"),
    ("USR-003", "Platform Admin", "admin@voiceguard.demo", "Administrator", "Platform Admin", "admin123"),
]


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def build_users() -> dict[str, dict]:
    users = {}
    for user_id, name, email, role, department, password in _ACCOUNTS:
        override = os.environ.get(f"VG_PASSWORD_{email.split('@')[0].upper()}")
        salt = secrets.token_bytes(16)
        users[email] = {"profile": {"id": user_id, "name": name, "email": email, "role": role,
                                    "department": department},
                        "salt": salt, "hash": _hash(override or password, salt)}
    return users


def check_password(users: dict, email: str, password: str) -> dict | None:
    record = users.get(email.strip().lower())
    # hash even for unknown users so timing does not reveal which emails exist
    candidate = _hash(password, record["salt"] if record else b"0" * 16)
    if record and hmac.compare_digest(candidate, record["hash"]):
        return record["profile"]
    return None


def issue_token(secret: str, user: dict, hours: int) -> str:
    return jwt.encode({"sub": user["email"], "exp": int(time.time()) + hours * 3600}, secret, algorithm="HS256")


def user_from_token(app, token: str) -> dict | None:
    try:
        claims = jwt.decode(token, app.state.settings.secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    record = app.state.users.get(claims.get("sub", ""))
    return record["profile"] if record else None


def current_user(request: Request) -> dict:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    user = user_from_token(request.app, token) if scheme.lower() == "bearer" else None
    if not user:
        raise HTTPException(401, "Sign in required", headers={"WWW-Authenticate": "Bearer"})
    return user


def require(*roles: str):
    def dependency(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, f"Requires role: {' or '.join(roles)}")
        return user

    return dependency


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque] = defaultdict(deque)

    def check(self, request: Request, bucket: str, limit: int, window: float = 60.0) -> None:
        key = f"{bucket}:{request.client.host if request.client else '?'}"
        hits, moment = self._hits[key], time.monotonic()
        while hits and moment - hits[0] > window:
            hits.popleft()
        if len(hits) >= limit:
            raise HTTPException(429, "Too many requests, wait a minute")
        hits.append(moment)
