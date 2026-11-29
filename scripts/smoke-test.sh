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
    # ALE-89: Design kommt serverseitig aus dem Cookie (kein Aufblitzen), Statusleiste passend
    classic=$(curl -fsS http://127.0.0.1:3999/)
    case "$classic" in *'data-design="klassisch"'*) ;; *) echo "start page without classic design"; exit 1 ;; esac
    case "$classic" in *theme-color*) ;; *) echo "start page without theme-color"; exit 1 ;; esac
    case "$classic" in *'content="#ffffff"'*) ;; *) echo "classic theme-color missing"; exit 1 ;; esac
    colourful=$(curl -fsS -b 'vt_design=bunt' http://127.0.0.1:3999/)
    case "$colourful" in *'data-design="bunt"'*) ;; *) echo "design cookie not applied on the server"; exit 1 ;; esac
    case "$colourful" in *'content="#f5f3ff"'*) ;; *) echo "colourful theme-color missing"; exit 1 ;; esac
    # Wahl wird vom Server als Cookie gesetzt (Safari kürzt Skript-Cookies), auch ohne Admin-Rolle
    saved=$(curl -fsS -o /dev/null -D - -X PUT -H 'Content-Type: application/json' -H 'Remote-Role: Vokabeln' -d '{"design":"bunt"}' http://127.0.0.1:3999/api/design)
    case "$saved" in *'vt_design=bunt'*) ;; *) echo "design not stored as cookie"; exit 1 ;; esac
    echo "design: ok"
    # ALE-91: eigener Lernstand je Pangolin-Benutzer; ohne Remote-User nur eine Meldung (403 Forbidden, keine Daten)
    overview=$(curl -fsS -H 'Remote-User: smoke' 'http://127.0.0.1:3999/api/overview?language=latein')
    echo "overview: $overview"
    case "$overview" in *'"due":'*) ;; *) echo "overview without due count"; exit 1 ;; esac
    code=$(curl -sS -o /tmp/smoke-anon.$$ -w '%{http_code}' 'http://127.0.0.1:3999/api/overview?language=latein')
    [ "$code" = "403" ] && grep -q Forbidden /tmp/smoke-anon.$$ || { echo "overview without Remote-User returned $code"; exit 1; }
    rm -f /tmp/smoke-anon.$$
    # Rollen (ALE-90): proxy.ts muss im Standalone-Image aktiv sein. Ohne -f, weil 403 hier erwartet ist.
    status() { curl -sS --path-as-is -o /tmp/smoke-body.$$ -w '%{http_code}' "$@"; }
    code=$(status http://127.0.0.1:3999/api/textbooks)
    [ "$code" = "403" ] && grep -q Forbidden /tmp/smoke-body.$$ || { echo "admin api without role returned $code"; exit 1; }
    code=$(status -H 'Remote-Role: Vokabeln' http://127.0.0.1:3999/api/textbooks)
    [ "$code" = "403" ] || { echo "admin api with role Vokabeln returned $code"; exit 1; }
    code=$(status -H 'Remote-Role: Admin' http://127.0.0.1:3999/api/textbooks)
    [ "$code" = "200" ] || { echo "admin api with role Admin returned $code"; exit 1; }
    code=$(status -H 'Remote-User: smoke' -H 'Remote-Role: Vokabeln' http://127.0.0.1:3999/api/users)
    [ "$code" = "403" ] || { echo "user management with role Vokabeln returned $code"; exit 1; }
    code=$(status -H 'Remote-Role: Admin' http://127.0.0.1:3999/api/users)
    [ "$code" = "200" ] && grep -q smoke /tmp/smoke-body.$$ || { echo "user management did not list the smoke user ($code)"; exit 1; }
    for p in /%61pi/textbooks /api%2Ftextbooks /%2561pi/textbooks /API/textbooks /api//textbooks; do
      code=$(status "http://127.0.0.1:3999$p")
      [ "$code" != "200" ] || { echo "admin api path $p bypassed the role check"; exit 1; }
    done
    code=$(status http://127.0.0.1:3999/admin)
    [ "$code" = "200" ] && grep -q "Keine Berechtigung" /tmp/smoke-body.$$ || { echo "admin page without role returned $code without notice"; exit 1; }
    rm -f /tmp/smoke-body.$$
    echo "roles: ok"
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
