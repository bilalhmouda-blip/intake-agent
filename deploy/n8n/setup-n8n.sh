#!/usr/bin/env bash
# deploy/n8n/setup-n8n.sh — run on vps1 as root. Starts n8n, imports credentials and workflows,
# connects the Intake API to it. Secrets are generated or read on the server and never printed.
set -euo pipefail
SRC=/opt/intake-agent/deploy/n8n
mkdir -p /opt/n8n /etc/n8n
cp "$SRC/docker-compose.yml" /opt/n8n/docker-compose.yml

# 1. n8n env: encryption key + webhook token (created once), Slack channel
if [ ! -f /etc/n8n/n8n.env ]; then
  umask 077
  {
    echo "N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)"
    echo "INTAKE_WEBHOOK_TOKEN=$(openssl rand -hex 24)"
    grep '^SLACK_CHANNEL_ID=' /etc/intake-agent/intake.env
  } > /etc/n8n/n8n.env
fi
chmod 600 /etc/n8n/n8n.env

# 2. start n8n
docker compose -f /opt/n8n/docker-compose.yml up -d
for i in $(seq 1 60); do curl -fs http://127.0.0.1:5678/healthz >/dev/null && break; sleep 2; done
echo "n8n health: $(curl -fs http://127.0.0.1:5678/healthz || echo not-ready)"

# 3. credentials (decrypted JSON, encrypted by n8n on import), built from server-side secrets
TMP=$(mktemp -d); chmod 700 "$TMP"
python3 - "$TMP/creds.json" <<'PY'
import json, sys
env = dict(l.split("=", 1) for l in open("/etc/intake-agent/intake.env").read().splitlines() if "=" in l)
basic_pw = open("/etc/n8n/intake-api-password").read().strip()
creds = [
  {"id": "IntakeApiLogin01", "name": "Intake API login", "type": "httpBasicAuth",
   "data": {"user": "agency", "password": basic_pw}},
  {"id": "SlackBotToken001", "name": "Slack bot token", "type": "httpHeaderAuth",
   "data": {"name": "Authorization", "value": "Bearer " + env["SLACK_BOT_TOKEN"]}},
]
json.dump(creds, open(sys.argv[1], "w"))
PY
docker cp "$TMP/creds.json" n8n:/tmp/creds.json
docker exec -u root n8n sh -c 'chown node:node /tmp/creds.json && chmod 600 /tmp/creds.json'
docker exec n8n n8n import:credentials --input=/tmp/creds.json
docker exec -u root n8n rm -f /tmp/creds.json
rm -rf "$TMP"

# 4. workflows (error workflow first, so the others can point at it), then activate
for f in 3-error-alerts 1-intake-by-webhook 2-after-decision; do
  docker cp "$SRC/workflows/$f.json" n8n:/tmp/$f.json
  docker exec -u root n8n chown node:node /tmp/$f.json
  docker exec n8n n8n import:workflow --input=/tmp/$f.json
done
for id in IntakeWebhook001 AfterDecision001; do
  docker exec n8n n8n update:workflow --id=$id --active=true
done
docker restart n8n >/dev/null
for i in $(seq 1 60); do curl -fs http://127.0.0.1:5678/healthz >/dev/null && break; sleep 2; done

# 5. tell the Intake API where to send decisions
TOKEN=$(grep '^INTAKE_WEBHOOK_TOKEN=' /etc/n8n/n8n.env | cut -d= -f2-)
cp /etc/intake-agent/intake.env /etc/intake-agent/intake.env.bak-pre-n8n
grep -v -E '^(N8N_DECISION_WEBHOOK_URL|N8N_WEBHOOK_TOKEN)=' /etc/intake-agent/intake.env.bak-pre-n8n > /etc/intake-agent/intake.env
{ echo "N8N_DECISION_WEBHOOK_URL=http://127.0.0.1:5678/webhook/intake-decision"; echo "N8N_WEBHOOK_TOKEN=$TOKEN"; } >> /etc/intake-agent/intake.env
chown root:intake /etc/intake-agent/intake.env; chmod 640 /etc/intake-agent/intake.env
systemctl restart intake-agent

# 6. public HTTPS for the n8n editor and webhooks on port 8443
tailscale funnel --bg --https=8443 http://127.0.0.1:5678 >/dev/null
echo "setup done"
