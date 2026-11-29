// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

/**
 * ALE-86: Datenmigration, die bei lateinischen Vokabeln nur die Formen übrig lässt, die das Buch nennt
 * (Verben: erste Stammform, Substantive: kein Genitiv). Läuft gegen eine echte SQLite-Datei: erst alle
 * Migrationen davor, dann Testdaten, dann die neue Migration.
 */
const MIGRATION = "20261129130000_latin_book_forms_only";

const dir = mkdtempSync(path.join(tmpdir(), "vokabeltrainer-migration-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

type Prisma = typeof import("@/lib/prisma").prisma;
let prisma: Prisma;

const migrationsDir = path.resolve(__dirname, "../prisma/migrations");

async function runMigration(name: string) {
  const sql = readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8");
  for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) {
    await prisma.$executeRawUnsafe(stmt);
  }
}

async function insertVocab(id: string, lessonId: string, v: Record<string, string | number | null>) {
  const cols = ["id", "lessonId", "updatedAt", "meanings", ...Object.keys(v)];
  const values = [id, lessonId, new Date().toISOString(), JSON.stringify(["x"]), ...Object.values(v)];
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Vocab" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    ...values,
  );
}

beforeAll(async () => {
  ({ prisma } = await import("@/lib/prisma"));
  const earlier = readdirSync(migrationsDir)
    .filter((d) => /^\d{14}_/.test(d) && d < MIGRATION)
    .sort();
  for (const m of earlier) await runMigration(m);

  await prisma.$executeRawUnsafe(`INSERT INTO "Textbook" ("id", "name", "language") VALUES ('tl', 'Latein', 'latein'), ('te', 'Englisch', 'englisch')`);
  await prisma.$executeRawUnsafe(`INSERT INTO "Lesson" ("id", "textbookId", "name") VALUES ('ll', 'tl', 'Wortschatz 2'), ('le', 'te', 'Unit 1')`);

  await insertVocab("monere", "ll", { term: "monēre", wordType: "verb", stemForms: "moneō, monuī, monitum", box: 1, wrongCount: 2 });
  await insertVocab("lemma", "ll", { term: "laudāre", wordType: "verb", stemForms: "laudāre, laudō, laudāvī, laudātum" });
  await insertVocab("single", "ll", { term: "vocāre", wordType: "verb", stemForms: "vocō" });
  await insertVocab("esse", "ll", { term: "esse", wordType: "verb", stemForms: "sum, fuī, –" });
  await insertVocab("none", "ll", { term: "audīre", wordType: "verb", stemForms: null });
  await insertVocab("orator", "ll", { term: "ōrātor", wordType: "noun", genitive: "ōrātōris", genus: "m", box: 3, correctCount: 4 });
  await insertVocab("other", "ll", { term: "ecce", wordType: "other", stemForms: "a, b", genitive: "x" });
  await insertVocab("go", "le", { term: "to go", wordType: "verb", irregular: 1, simplePast: "went", pastParticiple: "gone", stemForms: "go, went" });
  await insertVocab("friend", "le", { term: "friend", wordType: "noun", genitive: "friend's" });

  await runMigration(MIGRATION);
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

async function row(id: string) {
  return prisma.vocab.findUniqueOrThrow({ where: { id } });
}

describe(`migration ${MIGRATION}`, () => {
  it("keeps only the first stem form of Latin verbs", async () => {
    expect((await row("monere")).stemForms).toBe("moneō");
  });

  it("drops a stored lemma before keeping the first stem form", async () => {
    expect((await row("lemma")).stemForms).toBe("laudō");
  });

  it("leaves single forms and empty stem forms unchanged", async () => {
    expect((await row("single")).stemForms).toBe("vocō");
    expect((await row("esse")).stemForms).toBe("sum");
    expect((await row("none")).stemForms).toBeNull();
  });

  it("removes the genitive of Latin nouns and keeps the genus", async () => {
    const r = await row("orator");
    expect(r.genitive).toBeNull();
    expect(r.genus).toBe("m");
  });

  it("keeps learning progress", async () => {
    expect(await row("monere")).toMatchObject({ box: 1, wrongCount: 2 });
    expect(await row("orator")).toMatchObject({ box: 3, correctCount: 4 });
  });

  it("does not touch other word types or English textbooks", async () => {
    expect(await row("other")).toMatchObject({ stemForms: "a, b", genitive: "x" });
    expect(await row("go")).toMatchObject({ stemForms: "go, went", simplePast: "went", pastParticiple: "gone" });
    expect((await row("friend")).genitive).toBe("friend's");
  });
});
