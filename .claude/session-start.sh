#!/usr/bin/env bash
# Prepares Claude Code cloud sessions; local sessions are left untouched.
# Tool output goes to stderr: SessionStart stdout would land in Claude's context.
set -euo pipefail

[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0

trap 'echo "Cloud setup failed: run \"pnpm install\" and \"pnpm db:generate\" before lint or tests."; exit 0' ERR

# Throwaway SQLite database like CI; Prisma's config requires DATABASE_URL.
# A value set in the cloud environment wins and is already in the session.
if [ -z "${DATABASE_URL:-}" ]; then
  export DATABASE_URL="file:/tmp/dev.db"
  if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
    echo "export DATABASE_URL=\"$DATABASE_URL\"" >> "$CLAUDE_ENV_FILE"
  fi
fi

# corepack runs the pnpm version pinned in package.json (packageManager) without
# asking to download it; CI=true because hooks have no TTY for pnpm prompts.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

cd "$CLAUDE_PROJECT_DIR"
CI=true corepack pnpm install --frozen-lockfile >&2
corepack pnpm db:generate >&2
echo "Cloud setup: dependencies installed, Prisma client generated."
