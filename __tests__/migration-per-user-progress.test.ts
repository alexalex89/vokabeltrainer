// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-91: Der gemeinsame Lernstand wandert an den Platzhalter "Bisheriger Lernstand", Antworten bekommen den
 * Benutzer, bestehende Lektionen werden für alle frei. Läuft gegen echte SQLite-Dateien: erst alle Migrationen davor,
 * dann Testdaten, dann die neue Migration (in einer Transaktion, BEGIN/COMMIT wie in der Datei).
 */
const MIGRATION = "20261129170000_per_user_progress";
const migrationsDir = path.resolve(__dirname, "../prisma/migrations");
const dir = mkdtempSync(path.join(tmpdir(), "vokabeltrainer-migration-"));

type Prisma = typeof import("@/lib/prisma").prisma;
const clients: Prisma[] = [];

async function freshDb(name: string): Promise<Prisma> {
  const { PrismaClient } = await import("@/prisma/generated/prisma/client/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${path.join(dir, name)}` }) });
  clients.push(client);
  return client;
}

async function runMigration(db: Prisma, name: string) {
  const sql = readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8");
  for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) {
    await db.$executeRawUnsafe(stmt);
  }
}

async function migrateBefore(db: Prisma) {
  const earlier = readdirSync(migrationsDir)
    .filter((d) => /^\d{14}_/.test(d) && d < MIGRATION)
    .sort();
  for (const m of earlier) await runMigration(db, m);
}

let db: Prisma;
let empty: Prisma;
const asked = new Date("2026-11-20T22:30:00Z");

beforeAll(async () => {
  db = await freshDb("data.db");
  await migrateBefore(db);
  await db.$executeRawUnsafe(`INSERT INTO "Textbook" ("id", "name", "language") VALUES ('tb', 'Buch', 'latein')`);
  await db.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name") VALUES ('l1', 'tb', 'L1'), ('l2', 'tb', 'L2')`);
  const now = new Date().toISOString();
  await db.$executeRawUnsafe(
    `INSERT INTO "Vocab" ("id", "lessonId", "term", "meanings", "updatedAt", "box", "correctCount", "wrongCount", "lastAskedAt") VALUES
     ('practiced', 'l1', 'servus', '["Sklave"]', ?, 3, 4, 1, ?),
     ('wrong', 'l1', 'et', '["und"]', ?, 1, 0, 2, ?),
     ('fresh', 'l2', 'sed', '["aber"]', ?, 1, 0, 0, NULL)`,
    now,
    asked.getTime(),
    now,
    asked.getTime(),
    now,
  );
  await db.$executeRawUnsafe(
    `INSERT INTO "Attempt" ("id", "vocabId", "mode", "correct", "box", "createdAt") VALUES
     ('a1', 'practiced', 'leitner', 1, 3, ?), ('a2', 'wrong', 'test', 0, NULL, ?)`,
    asked.getTime(),
    asked.getTime(),
  );
  await runMigration(db, MIGRATION);

  empty = await freshDb("empty.db");
  await migrateBefore(empty);
  await empty.$executeRawUnsafe(`INSERT INTO "Textbook" ("id", "name", "language") VALUES ('tb', 'Buch', 'latein')`);
  await empty.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name") VALUES ('l1', 'tb', 'L1')`);
  await empty.$executeRawUnsafe(`INSERT INTO "Vocab" ("id", "lessonId", "term", "updatedAt") VALUES ('v', 'l1', 'et', ?)`, new Date().toISOString());
  await runMigration(empty, MIGRATION);
});

afterAll(async () => {
  for (const c of clients) await c.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

describe(`migration ${MIGRATION}`, () => {
  it("creates the placeholder user for the shared progress", async () => {
    // Explizites select: der aktuelle Client kennt schon Spalten späterer Migrationen (z. B. classId, ALE-97)
    expect(await db.user.findMany({ select: { id: true, remoteUser: true, displayName: true, isAdmin: true } })).toEqual([
      expect.objectContaining({ id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand", isAdmin: false }),
    ]);
  });

  it("copies the progress of practiced vocabs unchanged", async () => {
    const rows = await db.progress.findMany({ orderBy: { vocabId: "asc" } });
    expect(rows).toEqual([
      { userId: "legacy", vocabId: "practiced", box: 3, correctCount: 4, wrongCount: 1, lastAskedAt: asked },
      { userId: "legacy", vocabId: "wrong", box: 1, correctCount: 0, wrongCount: 2, lastAskedAt: asked },
    ]);
  });

  it("keeps every attempt and assigns it to the placeholder", async () => {
    const rows = await db.attempt.findMany({ orderBy: { id: "asc" } });
    expect(rows).toEqual([
      { id: "a1", vocabId: "practiced", userId: "legacy", mode: "leitner", correct: true, box: 3, createdAt: asked },
      { id: "a2", vocabId: "wrong", userId: "legacy", mode: "test", correct: false, box: null, createdAt: asked },
    ]);
  });

  it("keeps lessons and vocabs; existing lessons are released to all, new ones are locked", async () => {
    expect(await db.vocab.count()).toBe(3);
    expect((await db.lesson.findMany({ orderBy: { id: "asc" } })).map((l) => [l.id, l.releasedToAll])).toEqual([
      ["l1", true],
      ["l2", true],
    ]);
    const created = await db.lesson.create({ data: { textbookId: "tb", name: "L3" } });
    expect(created.releasedToAll).toBe(false);
  });

  it("leaves foreign keys consistent", async () => {
    expect(await db.$queryRawUnsafe(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("creates no placeholder without previous progress", async () => {
    expect(await empty.user.count()).toBe(0);
    expect(await empty.progress.count()).toBe(0);
    expect((await empty.lesson.findFirstOrThrow()).releasedToAll).toBe(true);
  });
});
