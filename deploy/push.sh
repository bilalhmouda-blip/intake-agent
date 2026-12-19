#!/usr/bin/env bash
# deploy/push.sh — build the dashboard on this Mac and deploy backend + dashboard to vps1.
# Usage: ./deploy/push.sh [--skip-build]
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${HOST:-vps1}"

if [[ "${1:-}" != "--skip-build" ]]; then
  (cd frontend && npm run build >/dev/null) && echo "dashboard built"
fi

COPYFILE_DISABLE=1 tar czf - --no-xattrs --exclude='__pycache__' backend/app backend/requirements.txt frontend/dist deploy 2>/dev/null |
ssh -o BatchMode=yes "$HOST" 'set -e
  rm -rf /tmp/ia && mkdir -p /tmp/ia && tar xzf - -C /tmp/ia 2>/dev/null
  sudo rm -rf /opt/intake-agent/backend/app /opt/intake-agent/frontend/dist
  sudo cp -r /tmp/ia/backend/app /tmp/ia/backend/requirements.txt /opt/intake-agent/backend/
  sudo cp -r /tmp/ia/frontend/dist /opt/intake-agent/frontend/
  sudo cp -r /tmp/ia/deploy /opt/intake-agent/
  rm -rf /tmp/ia
  sudo systemctl restart intake-agent
  sleep 2
  systemctl is-active intake-agent'
echo "deployed to $HOST"
