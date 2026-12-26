import time
from collections import defaultdict, deque

import jwt
from fastapi import Depends, HTTPException, Request

from . import settings

_jwks = None
if settings.CLERK_JWKS_URL:
    _jwks = jwt.PyJWKClient(settings.CLERK_JWKS_URL, ssl_context=settings.SSL_CONTEXT)


def current_user(request: Request) -> dict:
    if _jwks is None:
        raise HTTPException(500, "CLERK_JWKS_URL is not set on the server.")

    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in to continue.")

    try:
        key = _jwks.get_signing_key_from_jwt(token)
        return jwt.decode(token, key.key, algorithms=["RS256"], leeway=10, options={"verify_aud": False})
    except jwt.PyJWKClientConnectionError:
        raise HTTPException(503, "Could not reach the sign-in service. Try again.")
    except jwt.PyJWTError:
        raise HTTPException(401, "Your session expired. Sign in again.")


def _plans(claims: dict) -> set[str]:
    # Clerk session tokens carry plans as "u:pro,o:team"
    return {p.strip().split(":")[-1] for p in (claims.get("pla") or "").split(",") if p.strip()}


def subscriber(claims: dict = Depends(current_user)) -> str:
    if settings.REQUIRED_PLAN and settings.REQUIRED_PLAN not in _plans(claims):
        raise HTTPException(403, "This feature needs an active subscription.")
    return claims["sub"]


class RateLimit:
    """Per-user limit. Counts live in memory, so each server instance keeps its own."""

    def __init__(self, calls: int, seconds: int = 60):
        self.calls = calls
        self.seconds = seconds
        self.hits: dict[str, deque] = defaultdict(deque)

    def __call__(self, user_id: str = Depends(subscriber)) -> str:
        now = time.monotonic()
        hits = self.hits[user_id]
        while hits and now - hits[0] > self.seconds:
            hits.popleft()
        if len(hits) >= self.calls:
            raise HTTPException(429, "Too many requests. Wait a minute and try again.")
        hits.append(now)
        return user_id
