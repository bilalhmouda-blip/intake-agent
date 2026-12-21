# Intake Agent

Turns a sales/onboarding call transcript into a structured client onboarding plan for a
lead-generation agency serving home-improvement companies: client profile, funnel to build,
access checklist (with client-facing how-to steps), integration feasibility, risks and open
questions. Plans go to Slack for approval and are tracked in a dashboard with per-run cost.

## Architecture

```
Browser ──► Tailscale Funnel (public HTTPS)
                │
                ▼
            Caddy :80  ── /         → React dashboard (static build)
                       └─ /api/*    → FastAPI on 127.0.0.1:8000 (systemd)
                                        ├─ OpenRouter  (LLM, strict JSON schema output)
                                        ├─ Supabase Postgres (EU region)
                                        ├─ Slack API   (Approve / Reject buttons)
                                        └─ n8n (Docker, :8443) ── workflows below
```

## n8n workflows (`deploy/n8n/workflows/`)

1. **Intake by webhook**: a form or call recorder posts a transcript with a shared token; n8n calls
   the Intake API with 3 retries and returns the plan's link. On failure it alerts Slack.
2. **After approval: onboarding kick-off**: the API notifies n8n on every decision; n8n reads the
   plan and posts a checklist to Slack (critical access, first funnel steps, client questions).
3. **Error alerts**: any failed workflow posts the step and the reason to Slack.

`deploy/n8n/setup-n8n.sh` starts n8n, generates its encryption key and webhook token on the server,
imports credentials and workflows, and connects the API.

## How it works

1. `POST /api/intakes` validates the transcript, checks the daily spend cap and per-IP rate limit.
2. The transcript is sent to OpenRouter with a **strict JSON schema** generated from the Pydantic
   `IntakePlan` model. The response is validated again server-side; invalid output is retried once.
3. Token usage and **actual USD cost** (from OpenRouter usage accounting) are stored per run.
4. The plan is posted to Slack with Block Kit buttons. Button clicks hit
   `POST /api/slack/interactions`, which verifies Slack's HMAC signature before updating status.
5. `GET /api/intakes/{id}/export.md` produces a client access guide that never asks for passwords
   (partner access, manager-account links, delegated roles).

## Guardrails

| Concern | Control |
|---|---|
| API cost | Daily USD cap (`DAILY_SPEND_CAP_USD`), rate limit per IP, transcript length limit |
| Secrets | `/etc/intake-agent/intake.env`, `root:intake 640`; nothing in the repo |
| GDPR | Fictional sample data; logs contain IDs and metrics only, never transcript text; Postgres option in an EU region |
| Slack spoofing | Signing-secret HMAC verification with 5-minute replay window |
| Service | Dedicated `intake` system user, systemd hardening (`ProtectSystem=strict`, `NoNewPrivileges`, ...) |
| Host | UFW (22, 80 only), SSH key-only, root login disabled |

## Stack

FastAPI, Pydantic v2, SQLAlchemy, httpx; React, TypeScript, Vite, Tailwind; Caddy, systemd, Docker;
Supabase Postgres (EU); n8n; Tailscale Funnel; OpenRouter (`anthropic/claude-haiku-5.5` by default,
about $0.0024 per intake)

## Layout

```
backend/app/
  main.py      API routes
  llm.py       prompt, strict schema, OpenRouter call, cost accounting
  schemas.py   IntakePlan contract
  db.py        models (intakes, events), spend queries
  guards.py    rate limit, spend cap
  slack.py     Block Kit message, signature verification, decision updates
  samples.py   three fictional transcripts (US roofing, US HVAC, NL kitchens)
frontend/src/  dashboard (Intakes, New intake, Intake detail, Activity)
deploy/        systemd unit, Caddyfile, env template, push.sh
```

## Deploy

```bash
# on the server (once)
sudo useradd --system --home /opt/intake-agent --shell /usr/sbin/nologin intake
sudo mkdir -p /opt/intake-agent/{backend,frontend,data} /etc/intake-agent
sudo cp deploy/intake.env.example /etc/intake-agent/intake.env   # fill in keys
sudo chown root:intake /etc/intake-agent/intake.env && sudo chmod 640 /etc/intake-agent/intake.env
cd /opt/intake-agent/backend && sudo python3 -m venv .venv && sudo .venv/bin/pip install -r requirements.txt
sudo cp deploy/intake-agent.service /etc/systemd/system/ && sudo systemctl enable --now intake-agent
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy

# from a dev machine (builds the dashboard, ships code, restarts the service)
./deploy/push.sh
```

API docs: `/api/docs`
