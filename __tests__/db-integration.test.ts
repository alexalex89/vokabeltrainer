// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { jsonReq, makeReq, params } from "./helpers";

/**
 * Läuft gegen eine echte SQLite-Datei mit allen Migrationen (wie `prisma migrate deploy`, in Namensreihenfolge): prüft Driver-Adapter,
 * Json-Feld, createMany, Transaktion und onDelete: Cascade, die die Mock-Tests nicht abdecken.
 */
const dir = mkdtempSync(path.join(tmpdir(), "vokabeltrainer-test-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

type Prisma = typeof import("@/lib/prisma").prisma;
let prisma: Prisma;

beforeAll(async () => {
  ({ prisma } = await import("@/lib/prisma"));
  const migrationsDir = path.resolve(__dirname, "../prisma/migrations");
  const migrations = readdirSync(migrationsDir)
    .filter((d) => /^\d{14}_/.test(d))
    .sort();
  for (const migration of migrations) {
    const sql = readFileSync(path.join(migrationsDir, migration, "migration.sql"), "utf8");
    for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) {
      await prisma.$executeRawUnsafe(stmt);
    }
  }
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

describe("database integration", () => {
  it("runs the full flow: textbook → lesson → bulk vocabs → practice → answer → cascade delete", async () => {
    const { GET: health } = await import("@/app/api/health/route");
    expect((await health()).status).toBe(200);

    const { POST: createTextbook } = await import("@/app/api/textbooks/route");
    const tb = await (await createTextbook(jsonReq("/api/textbooks", "POST", { name: "Buch", language: "latein" }))).json();

    const { POST: createLesson } = await import("@/app/api/textbooks/[id]/lessons/route");
    const lesson = await (await createLesson(jsonReq("/x", "POST", { name: "Lektion 1" }), params({ id: tb.id }))).json();

    const { POST: bulk, GET: list } = await import("@/app/api/lessons/[id]/vocabs/route");
    const res = await bulk(
      jsonReq("/x", "POST", {
        items: [
          { term: "servus", meanings: ["Sklave", "Diener"], wordType: "noun", genitive: "servī", genus: "m" },
          { term: "et", meanings: "und, auch" },
        ],
      }),
      params({ id: lesson.id }),
    );
    expect(res.status).toBe(201);
    const vocabs = await (await list(makeReq("/x"), params({ id: lesson.id }))).json();
    expect(vocabs.map((v: { term: string; meanings: string[]; position: number }) => [v.term, v.meanings, v.position])).toEqual([
      ["servus", ["Sklave", "Diener"], 0],
      ["et", ["und", "auch"], 1],
    ]);

    // Sammel-Export (ALE-88) gegen die echte DB: Include, Filter und Reihenfolge
    const { POST: createLesson2 } = await import("@/app/api/textbooks/[id]/lessons/route");
    const empty = await (await createLesson2(jsonReq("/x", "POST", { name: "Lektion 2" }), params({ id: tb.id }))).json();
    const { GET: bulkExport } = await import("@/app/api/export/csv/route");
    const exported = await (await bulkExport(makeReq(`/api/export/csv?lesson=${empty.id}&lesson=${lesson.id}`))).text();
    expect(exported.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).map((l) => l.split(";").slice(0, 3).join(";"))).toEqual([
      "buch;lektion;begriff",
      "Buch;Lektion 1;servus",
      "Buch;Lektion 1;et",
    ]);
    expect((await bulkExport(makeReq("/api/export/csv?lesson=missing"))).status).toBe(404);
    const { DELETE: removeLesson } = await import("@/app/api/lessons/[id]/route");
    expect((await removeLesson(makeReq("/x"), params({ id: empty.id }))).status).toBe(204);

    const { GET: practice } = await import("@/app/api/practice/route");
    const { cards } = await (await practice(makeReq("/api/practice?language=latein"))).json();
    expect(cards).toHaveLength(2);
    expect(await (await practice(makeReq("/api/practice?language=englisch"))).json()).toEqual({ cards: [] });

    const { POST: answer } = await import("@/app/api/practice/answer/route");
    const servus = vocabs[0];
    const r = await (
      await answer(jsonReq("/x", "POST", { vocabId: servus.id, mode: "leitner", answers: { meaning: "diener", genitive: "servi", genus: "m" } }))
    ).json();
    expect(r).toMatchObject({ correct: true, box: 2 });
    await answer(jsonReq("/x", "POST", { vocabId: vocabs[1].id, mode: "test", answers: { meaning: "oder" } }));

    // Antwort-Log speichert das Fach nach der Antwort (Statistik "Fächer über die Zeit")
    expect((await prisma.attempt.findMany({ orderBy: { createdAt: "asc" }, select: { mode: true, box: true } })).map((a) => [a.mode, a.box])).toEqual([
      ["leitner", 2],
      ["test", 1],
    ]);

    const stored = await prisma.vocab.findUniqueOrThrow({ where: { id: servus.id } });
    expect(stored).toMatchObject({ box: 2, correctCount: 1 });
    expect(stored.lastAskedAt).toBeInstanceOf(Date);

    // box 2, gerade abgefragt → nicht mehr fällig; "et" bleibt in Fach 1
    const after = await (await practice(makeReq("/api/practice?language=latein"))).json();
    expect(after.cards.map((c: { prompt: string }) => c.prompt)).toEqual(["et"]);

    const { GET: errors } = await import("@/app/api/practice/route");
    const errorList = await (await errors(makeReq("/api/practice?language=latein&mode=errors"))).json();
    expect(errorList.cards.map((c: { prompt: string }) => c.prompt)).toEqual(["et"]);

    const { GET: overview } = await import("@/app/api/overview/route");
    expect(await (await overview(makeReq("/api/overview?language=latein"))).json()).toMatchObject({ total: 2, boxes: [1, 1, 0, 0, 0], due: 1, errors: 1 });

    const { GET: stats } = await import("@/app/api/stats/route");
    const st = await (await stats(makeReq("/api/stats?language=latein&days=7"))).json();
    expect(st.streak).toEqual({ current: 1, longest: 1, practicedToday: true });
    expect(st.totals).toEqual({ attempts: 2, correct: 1 });
    expect(st.days).toHaveLength(7);
    expect(st.days.at(-1)).toMatchObject({ attempts: 2, correct: 1, vocabs: 2, boxes: [1, 1, 0, 0, 0] });
    expect(st.lessons).toEqual([expect.objectContaining({ id: lesson.id, count: 2, boxes: [1, 1, 0, 0, 0], attempts: 2, correct: 1 })]);
    expect((await stats(makeReq(`/api/stats?language=englisch&lessonId=${lesson.id}`))).status).toBe(404);

    const { DELETE: removeTextbook } = await import("@/app/api/textbooks/[id]/route");
    expect((await removeTextbook(makeReq("/x"), params({ id: tb.id }))).status).toBe(204);
    expect(await prisma.lesson.count()).toBe(0);
    expect(await prisma.vocab.count()).toBe(0);
    expect(await prisma.attempt.count()).toBe(0);
  });
});
