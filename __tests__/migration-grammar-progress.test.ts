// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-101: neue Tabelle GrammarProgress; bestehende Daten (inkl. Formentrainer und Fertigkeiten) bleiben unverändert. Läuft gegen echte SQLite-Dateien: erst alle Migrationen
 * davor, dann Testdaten, dann die neue Migration.
 */
const MIGRATION = "20261205000000_grammar_progress";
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

beforeAll(async () => {
  db = await freshDb("data.db");
  await migrateBefore(db);
  await db.$executeRawUnsafe(`INSERT INTO "Textbook" ("id", "name", "language") VALUES ('tb', 'Buch', 'latein')`);
  await db.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name", "releasedToAll") VALUES ('l1', 'tb', 'L1', 1)`);
  await db.$executeRawUnsafe(`INSERT INTO "Vocab" ("id", "lessonId", "term", "meanings", "updatedAt") VALUES ('v1', 'l1', 'servus', '["Sklave"]', ?)`, new Date().toISOString());
  await db.$executeRawUnsafe(`INSERT INTO "User" ("id", "remoteUser", "displayName") VALUES ('u1', 'user-a', 'A'), ('u2', 'user-b', 'B')`);
  await db.$executeRawUnsafe(`INSERT INTO "LessonSkill" ("lessonId", "skillKey") VALUES ('l1', 'subst.dat')`);
  await db.$executeRawUnsafe(`INSERT INTO "GrammarAttempt" ("id", "userId", "skillKey", "taskType", "vocabId", "correct") VALUES ('g1', 'u1', 'subst.dat', 'build', 'v1', 1)`);
  await runMigration(db, MIGRATION);

  empty = await freshDb("empty.db");
  await migrateBefore(empty);
  await runMigration(empty, MIGRATION);
});

afterAll(async () => {
  for (const c of clients) await c.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

describe(`migration ${MIGRATION}`, () => {
  it("keeps users, grammar attempts and lesson skills; no progress yet (alles fällig)", async () => {
    expect(await db.user.count()).toBe(2);
    expect(await db.grammarAttempt.findUniqueOrThrow({ where: { id: "g1" } })).toMatchObject({ skillKey: "subst.dat", correct: true });
    expect(await db.lessonSkill.count()).toBe(1);
    expect(await db.grammarProgress.count()).toBe(0);
  });

  it("defaults to box 1 without dates; one row per user, skill and mode; deleting the user cascades", async () => {
    const row = await db.grammarProgress.create({ data: { userId: "u1", skillKey: "subst.dat", mode: "erkennen" } });
    expect(row).toMatchObject({ box: 1, correctCount: 0, wrongCount: 0, lastAskedAt: null, lastWrongAt: null });
    await db.grammarProgress.create({ data: { userId: "u1", skillKey: "subst.dat", mode: "bilden" } });
    await db.grammarProgress.create({ data: { userId: "u2", skillKey: "subst.dat", mode: "erkennen" } });
    await expect(db.grammarProgress.create({ data: { userId: "u1", skillKey: "subst.dat", mode: "erkennen" } })).rejects.toThrow();
    await expect(db.grammarProgress.create({ data: { userId: "gone", skillKey: "subst.dat", mode: "erkennen" } })).rejects.toThrow();
    await db.user.delete({ where: { id: "u1" } });
    expect(await db.grammarProgress.findMany({ select: { userId: true } })).toEqual([{ userId: "u2" }]);
  });

  it("leaves foreign keys consistent", async () => {
    expect(await db.$queryRawUnsafe(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("runs on an empty database", async () => {
    expect(await empty.grammarProgress.count()).toBe(0);
  });
});
