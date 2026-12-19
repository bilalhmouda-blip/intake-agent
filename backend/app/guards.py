# backend/app/guards.py
"""Cost and abuse guardrails: per-IP rate limit and daily spend cap."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from datetime import datetime, time as dtime, timezone

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from .config import get_settings
from .db import spend_since

_hits: dict[str, deque[float]] = defaultdict(deque)


def client_ip(request: Request) -> str:
    # Chain: visitor -> Tailscale Funnel -> Caddy -> uvicorn (all on localhost).
    # The leftmost X-Forwarded-For entry is the visitor as seen by Funnel.
    v = request.headers.get("x-forwarded-for")
    if v:
        return v.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check_rate_limit(ip: str) -> None:
    limit = get_settings().rate_limit_per_hour
    now = time.time()
    q = _hits[ip]
    while q and now - q[0] > 3600:
        q.popleft()
    if len(q) >= limit:
        retry = int(3600 - (now - q[0]))
        raise HTTPException(429, detail=f"Rate limit reached ({limit} intakes/hour). Try again in {retry // 60 + 1} min.")
    q.append(now)


def today_start_utc() -> datetime:
    return datetime.combine(datetime.now(timezone.utc).date(), dtime.min, tzinfo=timezone.utc)


def check_spend_cap(db: Session) -> None:
    cap = get_settings().daily_spend_cap_usd
    spent = spend_since(db, today_start_utc())
    if spent >= cap:
        raise HTTPException(402, detail=f"Daily demo budget reached (${spent:.2f} of ${cap:.2f}). Resets at 00:00 UTC.")
