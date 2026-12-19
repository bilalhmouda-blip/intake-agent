# backend/app/llm.py
"""OpenRouter client: transcript -> validated IntakePlan, with cost accounting."""
from __future__ import annotations

import json
import time
from dataclasses import dataclass

import httpx
from pydantic import ValidationError

from .config import get_settings
from .schemas import IntakePlan

OPENROUTER_URL = "https://openrouter.ai/api/v1"

SYSTEM_PROMPT = """You are the intake analyst of a performance-marketing agency that builds
local lead-generation systems for home-improvement companies (roofing, HVAC,
plumbing, remodeling, solar, etc.).

The agency's standard stack: Meta Ads and Google Ads (incl. Local Services Ads),
dedicated landing pages, GoHighLevel (GHL) as CRM with sub-accounts, forms,
pipelines, workflows, SMS/email follow-up, calendars, AI chat/voice agents,
review requests, plus conversion tracking (Meta Pixel + Conversions API, GA4,
Google Tag Manager, offline conversion upload).

From a sales/onboarding call transcript, produce the onboarding plan the
delivery team needs:

- summary: 3-4 sentences, plain business language.
- client: only facts stated or clearly implied in the transcript. Use null when unknown. Never invent numbers.
- funnel: ordered steps from first ad impression to booked job and review request, tailored to this client.
- access_checklist: every account/permission the agency must obtain from the client.
  Use agency best practice (e.g. partner access in Meta Business Manager rather than login credentials;
  Google Ads manager-account link; DNS access for the landing-page domain; GHL sub-account).
  how_to_grant: 2-5 short imperative steps the client can follow. Never ask the client to share passwords.
- integrations: each system mentioned or needed (CRM, calendar, call tracking, existing tools).
  feasibility: native (built-in GHL/ads feature), api (documented API/webhook), custom_build, or not_feasible.
- risks: delivery, compliance (SMS consent / A2P 10DLC in the US, GDPR in the EU), budget, tracking or
  operational risks. Be specific to this client.
- open_questions: what the account manager must still ask the client.
- estimated_setup_days: realistic integer.

Length limits (the plan is read on a dashboard, keep it tight):
- every description, reason, detail, mitigation and note: one sentence, max ~25 words
- funnel: 6-8 steps; access_checklist: 5-8 items; integrations: 3-6; risks: 3-6; open_questions: 4-7

Be concrete and specific to this client. Output must match the JSON schema exactly."""


@dataclass
class LLMResult:
    plan: IntakePlan
    model: str
    prompt_tokens: int
    completion_tokens: int
    cost_usd: float
    latency_ms: int


class LLMError(Exception):
    pass


_pricing_cache: dict[str, tuple[float, float]] = {}


def _strict_schema() -> dict:
    schema = IntakePlan.model_json_schema()

    def fix(node, is_props_map: bool = False):
        if isinstance(node, dict):
            if not is_props_map:  # "title"/"default" here are schema metadata, not field names
                node.pop("default", None)
                node.pop("title", None)
            if node.get("type") == "object" and "properties" in node:
                node["required"] = list(node["properties"].keys())
                node["additionalProperties"] = False
            for k, v in node.items():
                fix(v, is_props_map=(k in ("properties", "$defs") and not is_props_map))
        elif isinstance(node, list):
            for v in node:
                fix(v)

    fix(schema)
    return schema


async def _model_pricing(client: httpx.AsyncClient, model: str) -> tuple[float, float]:
    """USD per token (prompt, completion) from the public OpenRouter model list."""
    if model in _pricing_cache:
        return _pricing_cache[model]
    try:
        r = await client.get(f"{OPENROUTER_URL}/models", timeout=20)
        r.raise_for_status()
        for m in r.json().get("data", []):
            p = m.get("pricing", {})
            _pricing_cache[m["id"]] = (float(p.get("prompt", 0) or 0), float(p.get("completion", 0) or 0))
    except Exception:
        pass
    return _pricing_cache.get(model, (0.0, 0.0))


async def run_intake(transcript: str) -> LLMResult:
    s = get_settings()
    if not s.openrouter_api_key:
        raise LLMError("OPENROUTER_API_KEY is not configured on the server.")

    headers = {
        "Authorization": f"Bearer {s.openrouter_api_key}",
        "HTTP-Referer": s.public_dashboard_url or "https://intake-agent.local",
        "X-Title": "Intake Agent",
    }
    body = {
        "model": s.llm_model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Call transcript:\n\n<transcript>\n{transcript}\n</transcript>"},
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {"name": "intake_plan", "strict": True, "schema": _strict_schema()},
        },
        "usage": {"include": True},
    }

    started = time.perf_counter()
    async with httpx.AsyncClient(timeout=s.llm_timeout_s) as client:
        last_err = "unknown error"
        prompt_t = completion_t = 0
        cost = 0.0
        model_used = s.llm_model
        for attempt in range(2):  # one retry on invalid output
            try:
                r = await client.post(f"{OPENROUTER_URL}/chat/completions", headers=headers, json=body)
            except httpx.HTTPError as e:
                raise LLMError(f"Network error calling OpenRouter: {e.__class__.__name__}") from e
            if r.status_code != 200:
                try:
                    msg = r.json().get("error", {}).get("message", r.text[:300])
                except Exception:
                    msg = r.text[:300]
                raise LLMError(f"OpenRouter HTTP {r.status_code}: {msg}")

            data = r.json()
            usage = data.get("usage") or {}
            prompt_t += int(usage.get("prompt_tokens", 0))
            completion_t += int(usage.get("completion_tokens", 0))
            model_used = data.get("model", model_used)
            if usage.get("cost") is not None:
                cost += float(usage["cost"])
            else:
                pp, cp = await _model_pricing(client, s.llm_model)
                cost += int(usage.get("prompt_tokens", 0)) * pp + int(usage.get("completion_tokens", 0)) * cp

            try:
                content = data["choices"][0]["message"]["content"] or ""
                content = content.strip()
                if content.startswith("```"):
                    content = content.strip("`").split("\n", 1)[1].rsplit("```", 1)[0]
                plan = IntakePlan.model_validate(json.loads(content))
                return LLMResult(plan, model_used, prompt_t, completion_t, round(cost, 6),
                                 int((time.perf_counter() - started) * 1000))
            except (KeyError, IndexError, json.JSONDecodeError, ValidationError) as e:
                last_err = f"Invalid structured output: {e.__class__.__name__}"
                continue

    raise LLMError(last_err)
