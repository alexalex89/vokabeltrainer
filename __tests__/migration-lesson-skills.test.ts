// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-100: neue Tabelle LessonSkill; bestehende Daten (inkl. Freigaben und Formentrainer) bleiben unverändert. Läuft gegen echte SQLite-Dateien: erst alle Migrationen
 * davor, dann Testdaten, dann die neue Migration.
 */
const MIGRATION = "20261204000000_lesson_skills";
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
  await db.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name", "releasedToAll") VALUES ('l1', 'tb', 'L1', 1), ('l2', 'tb', 'L2', 0)`);
  await db.$executeRawUnsafe(`INSERT INTO "Vocab" ("id", "lessonId", "term", "meanings", "updatedAt") VALUES ('v1', 'l2', 'servus', '["Sklave"]', ?)`, new Date().toISOString());
  await db.$executeRawUnsafe(`INSERT INTO "User" ("id", "remoteUser", "displayName") VALUES ('u1', 'user-a', 'A')`);
  await db.$executeRawUnsafe(`INSERT INTO "LessonRelease" ("lessonId", "userId", "granted") VALUES ('l2', 'u1', 1)`);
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
  it("keeps lessons, vocabs, releases and grammar attempts; no skills yet (Übergang: alles frei)", async () => {
    expect(await db.lesson.count()).toBe(2);
    expect(await db.vocab.count()).toBe(1);
    expect(await db.lessonRelease.findMany({ select: { lessonId: true, userId: true, granted: true } })).toEqual([{ lessonId: "l2", userId: "u1", granted: true }]);
    expect(await db.grammarAttempt.findUniqueOrThrow({ where: { id: "g1" } })).toMatchObject({ skillKey: "subst.dat", correct: true });
    expect(await db.lessonSkill.count()).toBe(0);
  });

  it("stores one row per lesson and skill; deleting the lesson cascades", async () => {
    await db.lessonSkill.create({ data: { lessonId: "l1", skillKey: "subst.nom-akk" } });
    await db.lessonSkill.create({ data: { lessonId: "l2", skillKey: "subst.dat" } });
    await expect(db.lessonSkill.create({ data: { lessonId: "l1", skillKey: "subst.nom-akk" } })).rejects.toThrow();
    await expect(db.lessonSkill.create({ data: { lessonId: "gone", skillKey: "subst.dat" } })).rejects.toThrow();
    await db.lesson.delete({ where: { id: "l2" } });
    expect(await db.lessonSkill.findMany({ select: { lessonId: true, skillKey: true } })).toEqual([{ lessonId: "l1", skillKey: "subst.nom-akk" }]);
  });

  it("leaves foreign keys consistent", async () => {
    expect(await db.$queryRawUnsafe(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("runs on an empty database", async () => {
    expect(await empty.lessonSkill.count()).toBe(0);
  });
});
