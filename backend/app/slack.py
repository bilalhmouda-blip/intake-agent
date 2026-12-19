# backend/app/slack.py
"""Slack approval flow: post intake with Approve/Reject buttons, verify callbacks."""
from __future__ import annotations

import hashlib
import hmac
import time

import httpx

from .config import get_settings
from .db import Intake

SLACK_API = "https://slack.com/api"


def verify_signature(body: bytes, timestamp: str, signature: str) -> bool:
    secret = get_settings().slack_signing_secret
    if not secret or not timestamp or not signature:
        return False
    try:
        if abs(time.time() - int(timestamp)) > 300:
            return False
    except ValueError:
        return False
    base = b"v0:" + timestamp.encode() + b":" + body
    expected = "v0=" + hmac.new(secret.encode(), base, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


def _blocks(intake: Intake, decided: str | None = None, actor: str | None = None) -> list[dict]:
    plan = intake.plan or {}
    client = plan.get("client", {})
    access = plan.get("access_checklist", [])
    risks = plan.get("risks", [])
    critical = sum(1 for a in access if a.get("priority") == "critical")
    high_risks = sum(1 for r in risks if r.get("severity") == "high")
    s = get_settings()
    link = f"{s.public_dashboard_url.rstrip('/')}/#/intakes/{intake.id}" if s.public_dashboard_url else None

    blocks: list[dict] = [
        {"type": "header", "text": {"type": "plain_text", "text": f"New intake: {client.get('business_name', 'Unknown')}"}},
        {"type": "section", "fields": [
            {"type": "mrkdwn", "text": f"*Trade*\n{client.get('trade') or '—'}"},
            {"type": "mrkdwn", "text": f"*Location*\n{client.get('location') or '—'}"},
            {"type": "mrkdwn", "text": f"*Budget*\n{client.get('monthly_ad_budget') or 'Not stated'}"},
            {"type": "mrkdwn", "text": f"*Setup estimate*\n{plan.get('estimated_setup_days', '—')} days"},
        ]},
        {"type": "section", "text": {"type": "mrkdwn", "text": plan.get("summary", "")[:2900]}},
        {"type": "context", "elements": [{"type": "mrkdwn", "text":
            f"{len(access)} access items ({critical} critical) · {len(risks)} risks ({high_risks} high) · "
            f"`{intake.model}` · ${intake.cost_usd:.4f} · {intake.latency_ms / 1000:.1f}s · `{intake.id}`"}]},
    ]
    if decided:
        icon = "✅" if decided == "approved" else "⛔"
        blocks.append({"type": "section", "text": {"type": "mrkdwn", "text": f"{icon} *{decided.capitalize()}* by {actor}"}})
    else:
        actions = [
            {"type": "button", "style": "primary", "action_id": "intake_approve", "value": intake.id,
             "text": {"type": "plain_text", "text": "Approve"}},
            {"type": "button", "style": "danger", "action_id": "intake_reject", "value": intake.id,
             "text": {"type": "plain_text", "text": "Reject"}},
        ]
        if link:
            actions.append({"type": "button", "action_id": "intake_open", "url": link,
                            "text": {"type": "plain_text", "text": "Open in dashboard"}})
        blocks.append({"type": "actions", "elements": actions})
    return blocks


async def post_intake(intake: Intake) -> str | None:
    s = get_settings()
    if not s.slack_enabled:
        return None
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{SLACK_API}/chat.postMessage",
                         headers={"Authorization": f"Bearer {s.slack_bot_token}"},
                         json={"channel": s.slack_channel_id, "text": "New intake ready for review",
                               "blocks": _blocks(intake)})
        data = r.json()
        if not data.get("ok"):
            raise RuntimeError(f"Slack error: {data.get('error')}")
        return data.get("ts")


async def update_decision(intake: Intake, decided: str, actor: str) -> None:
    s = get_settings()
    if not s.slack_enabled or not intake.slack_ts:
        return
    async with httpx.AsyncClient(timeout=15) as c:
        await c.post(f"{SLACK_API}/chat.update",
                     headers={"Authorization": f"Bearer {s.slack_bot_token}"},
                     json={"channel": s.slack_channel_id, "ts": intake.slack_ts,
                           "text": f"Intake {decided}", "blocks": _blocks(intake, decided, actor)})
