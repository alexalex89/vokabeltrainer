// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-105: neue Tabelle LatinText; bestehende Daten (Bücher, Lektionen, Vokabeln, Grammatik) bleiben unverändert. Läuft gegen echte SQLite-Dateien: erst alle Migrationen
 * davor, dann Testdaten, dann die neue Migration.
 */
const MIGRATION = "20261206000000_latin_texts";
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
  await db.$executeRawUnsafe(`INSERT INTO "Textbook" ("id", "name", "language") VALUES ('tb', 'Buch', 'latein'), ('tb2', 'Buch 2', 'latein')`);
  await db.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name", "releasedToAll") VALUES ('l1', 'tb', 'L1', 1)`);
  await db.$executeRawUnsafe(`INSERT INTO "Vocab" ("id", "lessonId", "term", "meanings", "updatedAt") VALUES ('v1', 'l1', 'servus', '["Sklave"]', ?)`, new Date().toISOString());
  await db.$executeRawUnsafe(`INSERT INTO "User" ("id", "remoteUser", "displayName") VALUES ('u1', 'user-a', 'A')`);
  await db.$executeRawUnsafe(`INSERT INTO "LessonSkill" ("lessonId", "skillKey") VALUES ('l1', 'subst.dat')`);
  await db.$executeRawUnsafe(`INSERT INTO "GrammarProgress" ("userId", "skillKey", "mode") VALUES ('u1', 'subst.dat', 'erkennen')`);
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
  it("keeps textbooks, lessons, vocabs and grammar; no texts yet", async () => {
    expect(await db.textbook.count()).toBe(2);
    expect(await db.vocab.findUniqueOrThrow({ where: { id: "v1" } })).toMatchObject({ term: "servus", meanings: ["Sklave"] });
    expect(await db.lessonSkill.count()).toBe(1);
    expect(await db.grammarProgress.count()).toBe(1);
    expect(await db.latinText.count()).toBe(0);
  });

  it("defaults to a draft with empty lists; deleting the textbook cascades", async () => {
    const row = await db.latinText.create({ data: { textbookId: "tb", title: "Probe" } });
    expect(row).toMatchObject({ status: "draft", lessonIds: [], sentences: [], translation: "", model: "" });
    await db.latinText.create({ data: { textbookId: "tb2", title: "Andere" } });
    await expect(db.latinText.create({ data: { textbookId: "gone", title: "x" } })).rejects.toThrow();
    await db.textbook.delete({ where: { id: "tb" } });
    expect(await db.latinText.findMany({ select: { textbookId: true } })).toEqual([{ textbookId: "tb2" }]);
  });

  it("leaves foreign keys consistent", async () => {
    expect(await db.$queryRawUnsafe(`PRAGMA foreign_key_check`)).toEqual([]);
  });

  it("runs on an empty database", async () => {
    expect(await empty.latinText.count()).toBe(0);
  });
});
