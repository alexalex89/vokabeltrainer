#!/bin/sh
# Starts the image with an empty /data volume and waits for /api/health (runs migrate deploy + server.js,
# health does SELECT 1 through the native SQLite adapter). Usage: scripts/smoke-test.sh <image>
set -eu
IMAGE="$1"
NAME="vokabeltrainer-smoke-$$"
docker run -d --name "$NAME" -p 3999:3000 "$IMAGE" >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
for i in $(seq 1 60); do
  if body=$(curl -fsS http://127.0.0.1:3999/api/health 2>/dev/null); then
    echo "health: $body"
    case "$body" in *'"database":"connected"'*) ;; *) echo "unexpected health response"; exit 1 ;; esac
    page=$(curl -fsS -o /dev/null -w '%{http_code}' http://127.0.0.1:3999/)
    [ "$page" = "200" ] || { echo "start page returned $page"; exit 1; }
    overview=$(curl -fsS 'http://127.0.0.1:3999/api/overview?language=latein')
    echo "overview: $overview"
    # PWA: public/ muss im Image landen
    manifest=$(curl -fsS http://127.0.0.1:3999/manifest.webmanifest)
    case "$manifest" in *standalone*) ;; *) echo "manifest missing or without standalone"; exit 1 ;; esac
    for f in /icons/icon-192.png /icons/icon-512.png /icons/icon-maskable-512.png /icons/apple-touch-icon.png /icons/icon.svg /sw.js; do
      code=$(curl -fsS -o /dev/null -w '%{http_code}' "http://127.0.0.1:3999$f")
      [ "$code" = "200" ] || { echo "$f returned $code"; exit 1; }
    done
    echo "pwa assets: ok"
    exit 0
  fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" != "true" ]; then
    echo "container exited"; docker logs "$NAME"; exit 1
  fi
  sleep 2
done
echo "health check timed out"; docker logs "$NAME"; exit 1
