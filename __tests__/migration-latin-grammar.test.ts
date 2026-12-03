// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-99: neue Tabellen LatinLexeme und GrammarAttempt; bestehende Daten bleiben unverändert. Läuft gegen echte SQLite-Dateien: erst alle Migrationen
 * davor, dann Testdaten, dann die neue Migration (BEGIN/COMMIT wie in der Datei).
 */
const MIGRATION = "20261203000000_latin_grammar";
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
  await db.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name", "releasedToAll") VALUES ('l1', 'tb', 'L1', 1), ('l2', 'tb', 'L2', 0)`);
  await db.$executeRawUnsafe(`INSERT INTO "Vocab" ("id", "lessonId", "term", "meanings", "updatedAt") VALUES ('v1', 'l2', 'servus', '["Sklave"]', ?)`, new Date().toISOString());
  await db.$executeRawUnsafe(`INSERT INTO "User" ("id", "remoteUser", "displayName") VALUES ('u1', 'user-a', 'A')`);
  await db.$executeRawUnsafe(`INSERT INTO "Progress" ("userId", "vocabId", "box", "lastAskedAt") VALUES ('u1', 'v1', 4, ?)`, asked.getTime());
  await db.$executeRawUnsafe(`INSERT INTO "Attempt" ("id", "vocabId", "userId", "mode", "correct", "box", "createdAt") VALUES ('a1', 'v1', 'u1', 'leitner', 1, 4, ?)`, asked.getTime());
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
  it("keeps vocabs, users, progress and attempts", async () => {
    expect(await db.vocab.count()).toBe(1);
    expect(await db.user.count()).toBe(1);
    expect(await db.progress.findMany()).toEqual([{ userId: "u1", vocabId: "v1", box: 4, correctCount: 0, wrongCount: 0, lastAskedAt: asked }]);
    expect(await db.attempt.count()).toBe(1);
    expect(await db.latinLexeme.count()).toBe(0);
    expect(await db.grammarAttempt.count()).toBe(0);
  });

  it("stores classifications and attempts with defaults; cascade and set null on delete", async () => {
    await db.latinLexeme.create({ data: { vocabId: "v1", status: "ok", paradigm: "decl-o", stem: "serv", fingerprint: "fp" } });
    expect(await db.latinLexeme.findUniqueOrThrow({ where: { vocabId: "v1" } })).toMatchObject({ flags: [], source: "auto", reason: null });
    const g = await db.grammarAttempt.create({ data: { userId: "u1", skillKey: "subst.dat", taskType: "build", vocabId: "v1", correct: true } });
    expect(g.features).toEqual({});

    await db.vocab.delete({ where: { id: "v1" } });
    expect(await db.latinLexeme.count()).toBe(0);
    expect((await db.grammarAttempt.findUniqueOrThrow({ where: { id: g.id } })).vocabId).toBeNull();

    // Benutzer löschen kaskadiert in seine Grammatik-Antworten
    await db.user.delete({ where: { id: "u1" } });
    expect(await db.grammarAttempt.count()).toBe(0);
  });

  it("leaves foreign keys consistent", async () => {
    expect(await db.$queryRawUnsafe(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("runs on an empty database", async () => {
    expect(await empty.latinLexeme.count()).toBe(0);
    expect(await empty.grammarAttempt.count()).toBe(0);
  });
});
