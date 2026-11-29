# Project Instructions

- Public repository: no personal data (names, ages, schools, etc.) in code, docs, commits or PRs.
- Package manager: `pnpm` via corepack (`packageManager` in package.json).
- Checks before review: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:tz` (date/due logic uses Europe/Berlin calendar days).
- No `pnpm build` on the shared server (memory limit) – the build, the multi-arch Docker image and the container smoke test run in GitHub Actions (`ci.yml`, `docker.yml`).
- Prisma migrations run automatically at container start (`prisma migrate deploy`). Never edit existing migrations; add new ones. New required columns need a default or backfill.
- SQLite via `@prisma/adapter-better-sqlite3` (native module). It must keep working on amd64 and arm64; `docker.yml` starts every platform image before pushing.
- New environment variables are set in the server's compose repository, not here – name them in the PR.
- Route files under `app/api` may only export route handlers and Next.js route config.
