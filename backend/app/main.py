# backend/app/main.py
from __future__ import annotations

import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import slack
from .config import get_settings
from .db import Event, Intake, SessionLocal, init_db, log_event, spend_since, utcnow
from .guards import check_rate_limit, check_spend_cap, client_ip, today_start_utc
from .llm import LLMError, run_intake
from .samples import SAMPLE_BY_ID, SAMPLES
from .schemas import Decision, IntakeCreate, IntakeDetail, IntakePlan, IntakeSummary

# Logs carry IDs and metrics only, never transcript content (GDPR).
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("intake")
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    log.info("startup model=%s slack=%s cap=%.2f", settings.llm_model, settings.slack_enabled,
             settings.daily_spend_cap_usd)
    yield


app = FastAPI(title="Intake Agent API", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_list, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _summary(i: Intake) -> dict:
    return IntakeSummary(id=i.id, created_at=_utc(i.created_at), status=i.status,
                         business_name=i.business_name, trade=i.trade, location=i.location,
                         model=i.model, cost_usd=i.cost_usd, latency_ms=i.latency_ms,
                         source=i.source).model_dump(mode="json")


def _detail(i: Intake) -> dict:
    return IntakeDetail(**_summary(i), prompt_tokens=i.prompt_tokens, completion_tokens=i.completion_tokens,
                        decided_by=i.decided_by, decided_at=_utc(i.decided_at),
                        slack_posted=bool(i.slack_ts), error=i.error,
                        plan=IntakePlan.model_validate(i.plan) if i.plan else None,
                        transcript_chars=len(i.transcript or "")).model_dump(mode="json")


@app.get("/api/health")
def health():
    return {"ok": True, "model": settings.llm_model, "llm_configured": bool(settings.openrouter_api_key),
            "slack_enabled": settings.slack_enabled,
            "database": "postgres" if settings.database_url.startswith("postgres") else "sqlite",
            "daily_spend_cap_usd": settings.daily_spend_cap_usd,
            "rate_limit_per_hour": settings.rate_limit_per_hour,
            "max_transcript_chars": settings.max_transcript_chars}


@app.get("/api/samples")
def samples():
    return SAMPLES


@app.post("/api/intakes")
async def create_intake(body: IntakeCreate, request: Request, db: Session = Depends(get_db)):
    text = (body.transcript or "").strip()
    if len(text) < 200:
        raise HTTPException(422, detail="Transcript is too short (minimum 200 characters).")
    if len(text) > settings.max_transcript_chars:
        raise HTTPException(422, detail=f"Transcript exceeds {settings.max_transcript_chars} characters.")

    ip = client_ip(request)
    try:
        check_spend_cap(db)
        check_rate_limit(ip)
    except HTTPException as e:
        log_event(db, "guard.blocked", e.detail, meta={"status": e.status_code})
        raise

    source = (f"sample:{body.sample_id}" if body.sample_id in SAMPLE_BY_ID
              else "n8n" if body.channel == "n8n" else "pasted")
    intake = Intake(transcript=text, source=source, status="processing")
    db.add(intake)
    db.commit()

    try:
        res = await run_intake(text)
    except LLMError as e:
        intake.status, intake.error = "failed", str(e)
        db.commit()
        log_event(db, "intake.failed", f"Intake failed: {e}", intake.id)
        log.warning("intake failed id=%s err=%s", intake.id, e)
        raise HTTPException(502, detail=str(e))

    p = res.plan
    intake.plan = p.model_dump(mode="json")
    intake.business_name, intake.trade, intake.location = p.client.business_name, p.client.trade, p.client.location
    intake.model, intake.cost_usd, intake.latency_ms = res.model, res.cost_usd, res.latency_ms
    intake.prompt_tokens, intake.completion_tokens = res.prompt_tokens, res.completion_tokens
    intake.status = "pending"
    db.commit()
    log_event(db, "intake.created", f"Plan generated for {p.client.business_name}", intake.id,
              meta={"cost_usd": res.cost_usd, "latency_ms": res.latency_ms, "model": res.model})
    log.info("intake ok id=%s model=%s cost=%.5f ms=%d", intake.id, res.model, res.cost_usd, res.latency_ms)

    if settings.slack_enabled:
        try:
            intake.slack_ts = await slack.post_intake(intake)
            db.commit()
            log_event(db, "slack.posted", "Sent to Slack for approval", intake.id)
        except Exception as e:  # Slack must never break the intake
            log_event(db, "slack.error", f"Slack post failed: {e}", intake.id)

    return _detail(intake)


@app.get("/api/intakes")
def list_intakes(db: Session = Depends(get_db), limit: int = 100):
    rows = db.scalars(select(Intake).where(Intake.status != "processing")
                      .order_by(Intake.created_at.desc()).limit(min(limit, 500))).all()
    return [_summary(i) for i in rows]


@app.get("/api/intakes/{intake_id}")
def get_intake(intake_id: str, db: Session = Depends(get_db)):
    i = db.get(Intake, intake_id)
    if not i:
        raise HTTPException(404, detail="Intake not found")
    return _detail(i)


async def _decide(db: Session, i: Intake, decision: str, actor: str, via: str) -> None:
    if i.status not in ("pending",):
        raise HTTPException(409, detail=f"Intake already {i.status}")
    i.status, i.decided_by, i.decided_at = decision, actor, utcnow()
    db.commit()
    log_event(db, "decision", f"{decision.capitalize()} via {via}", i.id, actor=actor)
    try:
        await slack.update_decision(i, decision, actor)
    except Exception:
        pass
    await _notify_n8n(db, i, decision, actor)


async def _notify_n8n(db: Session, i: Intake, decision: str, actor: str) -> None:
    """Tell n8n about a decision so its follow-up workflow can run. Never blocks the decision."""
    if not settings.n8n_decision_webhook_url:
        return
    payload = {"intake_id": i.id, "decision": decision, "decided_by": actor,
               "business_name": i.business_name, "trade": i.trade, "location": i.location}
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(settings.n8n_decision_webhook_url, json=payload,
                             headers={"X-Webhook-Token": settings.n8n_webhook_token})
        ok = r.status_code < 300
        log_event(db, "n8n.notified" if ok else "n8n.error",
                  "Decision sent to n8n" if ok else f"n8n answered HTTP {r.status_code}", i.id)
    except httpx.HTTPError as e:
        log_event(db, "n8n.error", f"n8n not reachable: {e.__class__.__name__}", i.id)


@app.post("/api/intakes/{intake_id}/decision")
async def decide(intake_id: str, body: Decision, db: Session = Depends(get_db)):
    i = db.get(Intake, intake_id)
    if not i:
        raise HTTPException(404, detail="Intake not found")
    await _decide(db, i, body.decision, "Dashboard user", "dashboard")
    return _detail(i)


@app.get("/api/intakes/{intake_id}/export.md", response_class=PlainTextResponse)
def export_md(intake_id: str, db: Session = Depends(get_db)):
    i = db.get(Intake, intake_id)
    if not i or not i.plan:
        raise HTTPException(404, detail="Intake not found")
    p = IntakePlan.model_validate(i.plan)
    c = p.client
    out = [f"# Client Access Guide — {c.business_name}", "",
           f"_{c.trade} · {c.location}_", "", "## Summary", "", p.summary, "",
           "## Access we need from you", "",
           "We never ask for your passwords. Each item below grants our agency its own access, "
           "which you can remove at any time.", ""]
    for n, a in enumerate(p.access_checklist, 1):
        out += [f"### {n}. {a.platform} — {a.access_level} ({a.priority})", "", f"Why: {a.reason}", ""]
        out += [f"{k}. {step}" for k, step in enumerate(a.how_to_grant, 1)] + [""]
    out += ["## Open questions", ""] + [f"- {q}" for q in p.open_questions] + [""]
    out += [f"Estimated setup time: {p.estimated_setup_days} days", ""]
    headers = {"Content-Disposition": f'attachment; filename="access-guide-{i.id}.md"'}
    return PlainTextResponse("\n".join(out), headers=headers, media_type="text/markdown")


@app.get("/api/stats")
def stats(db: Session = Depends(get_db)):
    start = today_start_utc()
    done = select(Intake).where(Intake.status.in_(["pending", "approved", "rejected"])).subquery()
    total, avg_cost, avg_ms = db.execute(
        select(func.count(), func.coalesce(func.avg(done.c.cost_usd), 0), func.coalesce(func.avg(done.c.latency_ms), 0))
    ).one()
    by_status = dict(db.execute(select(Intake.status, func.count()).group_by(Intake.status)).all())
    week = []
    for d in range(6, -1, -1):
        day = start - timedelta(days=d)
        cnt = db.scalar(select(func.count()).select_from(Intake)
                        .where(Intake.created_at >= day, Intake.created_at < day + timedelta(days=1),
                               Intake.status != "failed")) or 0
        week.append({"date": day.date().isoformat(), "count": cnt})
    return {"total": total, "pending": by_status.get("pending", 0), "approved": by_status.get("approved", 0),
            "rejected": by_status.get("rejected", 0), "failed": by_status.get("failed", 0),
            "avg_cost_usd": round(float(avg_cost), 6), "avg_latency_ms": int(avg_ms),
            "spend_today_usd": round(spend_since(db, start), 6), "spend_cap_usd": settings.daily_spend_cap_usd,
            "spend_total_usd": round(spend_since(db, datetime(2000, 1, 1, tzinfo=timezone.utc)), 6),
            "last_7_days": week}


@app.get("/api/overview")
def overview(db: Session = Depends(get_db)):
    """Everything the overview page needs in one call."""
    start = today_start_utc()

    pending = db.scalars(select(Intake).where(Intake.status == "pending")
                         .order_by(Intake.created_at.desc()).limit(6)).all()
    queue = []
    for i in pending:
        p = i.plan or {}
        queue.append({
            **_summary(i),
            "summary": p.get("summary", ""),
            "critical_access": sum(1 for a in p.get("access_checklist", []) if a.get("priority") == "critical"),
            "access_items": len(p.get("access_checklist", [])),
            "high_risks": sum(1 for r in p.get("risks", []) if r.get("severity") == "high"),
            "setup_days": p.get("estimated_setup_days"),
            "budget": (p.get("client") or {}).get("monthly_ad_budget"),
        })

    days = []
    for d in range(6, -1, -1):
        day = start - timedelta(days=d)
        nxt = day + timedelta(days=1)
        cnt, cost = db.execute(select(func.count(), func.coalesce(func.sum(Intake.cost_usd), 0.0))
                               .where(Intake.created_at >= day, Intake.created_at < nxt,
                                      Intake.status != "processing")).one()
        days.append({"date": day.date().isoformat(), "count": cnt, "cost_usd": round(float(cost), 6)})

    trades = db.execute(select(Intake.trade, func.count()).where(Intake.trade.is_not(None))
                        .group_by(Intake.trade).order_by(func.count().desc()).limit(5)).all()

    return {"queue": queue, "days": days, "trades": [{"trade": t, "count": c} for t, c in trades]}


@app.get("/api/activity")
def activity(db: Session = Depends(get_db), limit: int = 50):
    rows = db.scalars(select(Event).order_by(Event.created_at.desc()).limit(min(limit, 200))).all()
    return [{"id": e.id, "created_at": _utc(e.created_at).isoformat(), "kind": e.kind, "intake_id": e.intake_id,
             "actor": e.actor, "message": e.message, "meta": e.meta} for e in rows]


@app.post("/api/slack/interactions")
async def slack_interactions(request: Request, db: Session = Depends(get_db)):
    raw = await request.body()
    if not slack.verify_signature(raw, request.headers.get("x-slack-request-timestamp", ""),
                                  request.headers.get("x-slack-signature", "")):
        raise HTTPException(401, detail="Invalid Slack signature")
    payload = json.loads(parse_qs(raw.decode()).get("payload", ["{}"])[0])
    action = (payload.get("actions") or [{}])[0]
    if action.get("action_id") not in ("intake_approve", "intake_reject"):
        return JSONResponse({})
    i = db.get(Intake, action.get("value", ""))
    if not i:
        return JSONResponse({})
    user = payload.get("user", {})
    actor = user.get("name") or user.get("username") or "Slack user"
    decision = "approved" if action["action_id"] == "intake_approve" else "rejected"
    try:
        await _decide(db, i, decision, f"{actor} (Slack)", "Slack")
    except HTTPException:
        pass
    return JSONResponse({})
