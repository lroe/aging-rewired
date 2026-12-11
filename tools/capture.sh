#!/usr/bin/env bash
# Capture the player from a disposable Xvfb display.
# Usage: capture.sh <duration-seconds> <output.mkv> [url]
set -euo pipefail

DUR="${1:?duration required}"
OUT="${2:?output required}"
URL="${3:-http://localhost:8100/?record=1&hold=1}"
DISP=":$(($$ % 40 + 100))"
PORT="$((9300 + $$ % 300))"
PROFILE="/tmp/opencode/cap-profile"
XPID=""
CPID=""

cleanup() {
  [ -n "$CPID" ] && kill "$CPID" 2>/dev/null || true
  [ -n "$XPID" ] && kill "$XPID" 2>/dev/null || true
  sleep 1
}
trap cleanup EXIT

# stop only the previous capture instances
for f in /tmp/opencode/cap-chrome.pid /tmp/opencode/cap-xvfb.pid; do
  if [ -f "$f" ]; then
    OLD=$(cat "$f")
    kill "$OLD" 2>/dev/null || true
  fi
done
sleep 1
rm -rf "$PROFILE" && mkdir -p "$PROFILE"

Xvfb "$DISP" -screen 0 1600x900x24 -nolisten tcp >/tmp/opencode/cap-xvfb.log 2>&1 &
XPID=$!
echo "$XPID" > /tmp/opencode/cap-xvfb.pid
sleep 1

env -u WAYLAND_DISPLAY DISPLAY="$DISP" google-chrome \
  --ozone-platform=x11 --disable-gpu \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
  --disable-background-timer-throttling --disable-gpu-vsync --disable-frame-rate-limit \
  --no-first-run --no-default-browser-check --disable-extensions \
  --window-position=0,0 --window-size=1600,900 --force-device-scale-factor=1 \
  --user-data-dir="$PROFILE" --remote-debugging-port="$PORT" \
  --autoplay-policy=no-user-gesture-required \
  --app="$URL" >/tmp/opencode/cap-chrome.log 2>&1 &
CPID=$!
echo "$CPID" > /tmp/opencode/cap-chrome.pid

for i in $(seq 1 80); do
  if curl -sf "http://127.0.0.1:${PORT}/json/list" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done
sleep 2

python3 "$(dirname "$0")/capture_driver.py" "$DUR" "$OUT" "$PORT" "$DISP"
echo "capture complete: $OUT"
