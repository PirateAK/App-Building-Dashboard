#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d .venv ]; then
  uv sync
fi

if [ -f /usr/local/lib/workshop-devguard.sh ]; then
    source /usr/local/lib/workshop-devguard.sh
    devguard_acquire "${APP_PORT:-3001}"
fi

exec uv run uvicorn main:app --host 0.0.0.0 --port "${APP_PORT:-3001}"
