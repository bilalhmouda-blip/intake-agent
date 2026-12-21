#!/usr/bin/env bash
# deploy/n8n/add-google-sheets.sh <sheet-id> — run on vps1 as root, after setup-n8n.sh.
# Imports the Google service account into n8n (encrypted) and re-imports workflow 2 with the sheet step.
set -euo pipefail
SHEET_ID="$1"
SRC=/opt/intake-agent/deploy/n8n

# sheet id for the workflow (not a secret)
grep -v '^ONBOARDING_SHEET_ID=' /etc/n8n/n8n.env > /etc/n8n/n8n.env.new || true
echo "ONBOARDING_SHEET_ID=$SHEET_ID" >> /etc/n8n/n8n.env.new
mv /etc/n8n/n8n.env.new /etc/n8n/n8n.env && chmod 600 /etc/n8n/n8n.env

# credential: service account key, never printed
TMP=$(mktemp -d); chmod 700 "$TMP"
python3 - "$TMP/c.json" <<'PY'
import json, sys
k = json.load(open("/etc/n8n/google-sa.json"))
json.dump([{"id": "GoogleSheetsSA01", "name": "Google service account", "type": "googleApi",
            "data": {"email": k["client_email"], "privateKey": k["private_key"], "httpNode": True,
                     "scopes": "https://www.googleapis.com/auth/spreadsheets"}}], open(sys.argv[1], "w"))
PY
docker cp "$TMP/c.json" n8n:/tmp/c.json
docker exec -u root n8n sh -c 'chown node:node /tmp/c.json && chmod 600 /tmp/c.json'
docker exec n8n n8n import:credentials --input=/tmp/c.json
docker exec -u root n8n rm -f /tmp/c.json
rm -rf "$TMP"

# updated workflow 2 (same id, so it replaces the old version), publish, restart with the new env
docker cp "$SRC/workflows/2-after-decision.json" n8n:/tmp/w2.json
docker exec -u root n8n chown node:node /tmp/w2.json
docker exec n8n n8n import:workflow --input=/tmp/w2.json
docker exec n8n n8n publish:workflow --id=AfterDecision001
docker compose -f /opt/n8n/docker-compose.yml up -d --force-recreate
for i in $(seq 1 60); do curl -fs http://127.0.0.1:5678/healthz >/dev/null && break; sleep 2; done
echo "n8n health: $(curl -fs http://127.0.0.1:5678/healthz || echo not-ready)"
