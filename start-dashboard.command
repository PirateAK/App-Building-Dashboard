#!/bin/bash
# App Building Dashboard — double-click launcher (macOS)
cd "$(dirname "$0")/app"
export DASHBOARD_LOCAL=1

if ! command -v uv >/dev/null 2>&1; then
  echo "First run: installing uv, please wait..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

if [ ! -d .venv ]; then
  echo "First run: setting up the dashboard, please wait..."
  uv sync
fi

echo
echo " Dashboard starting at:  http://127.0.0.1:8080"
echo " Your browser will open in a few seconds."
echo " Keep this window open while using the dashboard."
echo " To stop: close this window (or press Ctrl+C)."
echo
( sleep 4; open "http://127.0.0.1:8080" ) >/dev/null 2>&1 &
uv run uvicorn main:app --host 127.0.0.1 --port 8080
