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
    exit 0
  fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME")" != "true" ]; then
    echo "container exited"; docker logs "$NAME"; exit 1
  fi
  sleep 2
done
echo "health check timed out"; docker logs "$NAME"; exit 1
