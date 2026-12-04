// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { as, jsonReq, makeReq, params, taskVocabIds } from "./helpers";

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

    // ALE-91: neue Lektionen sind gesperrt, bis ein Admin sie freischaltet
    const { GET: practice } = await import("@/app/api/practice/route");
    expect(await (await practice(makeReq("/api/practice?language=latein", as("user-a")))).json()).toEqual({ cards: [] });
    const { PUT: updateLesson } = await import("@/app/api/lessons/[id]/route");
    expect((await updateLesson(jsonReq("/x", "PUT", { releasedToAll: true }), params({ id: lesson.id }))).status).toBe(200);

    const { cards } = await (await practice(makeReq("/api/practice?language=latein", as("user-a")))).json();
    expect(cards).toHaveLength(2);
    expect(await (await practice(makeReq("/api/practice?language=englisch", as("user-a")))).json()).toEqual({ cards: [] });

    const { POST: answer } = await import("@/app/api/practice/answer/route");
    const servus = vocabs[0];
    const r = await (
      await answer(
        jsonReq("/x", "POST", { vocabId: servus.id, mode: "leitner", answers: { meaning: "diener", genitive: "servi", genus: "m" } }, as("user-a")),
      )
    ).json();
    expect(r).toMatchObject({ correct: true, box: 2 });
    await answer(jsonReq("/x", "POST", { vocabId: vocabs[1].id, mode: "test", answers: { meaning: "oder" } }, as("user-a")));
    const userA = await prisma.user.findUniqueOrThrow({ where: { remoteUser: "user-a" } });

    // Antwort-Log speichert das Fach nach der Antwort (Statistik "Fächer über die Zeit") und den Benutzer
    expect(
      (await prisma.attempt.findMany({ orderBy: { createdAt: "asc" }, select: { mode: true, box: true, userId: true } })).map((a) => [a.mode, a.box, a.userId]),
    ).toEqual([
      ["leitner", 2, userA.id],
      ["test", 1, userA.id],
    ]);

    const stored = await prisma.progress.findUniqueOrThrow({ where: { userId_vocabId: { userId: userA.id, vocabId: servus.id } } });
    expect(stored).toMatchObject({ box: 2, correctCount: 1, wrongCount: 0 });
    expect(stored.lastAskedAt).toBeInstanceOf(Date);
    // die alten Spalten an Vocab bleiben unberührt
    expect(await prisma.vocab.findUniqueOrThrow({ where: { id: servus.id } })).toMatchObject({ box: 1, correctCount: 0, lastAskedAt: null });

    // box 2, gerade abgefragt → nicht mehr fällig; "et" bleibt in Fach 1
    const after = await (await practice(makeReq("/api/practice?language=latein", as("user-a")))).json();
    expect(after.cards.map((c: { prompt: string }) => c.prompt)).toEqual(["et"]);

    const errorList = await (await practice(makeReq("/api/practice?language=latein&mode=errors", as("user-a")))).json();
    expect(errorList.cards.map((c: { prompt: string }) => c.prompt)).toEqual(["et"]);

    const { GET: overview } = await import("@/app/api/overview/route");
    expect(await (await overview(makeReq("/api/overview?language=latein", as("user-a")))).json()).toMatchObject({ total: 2, boxes: [1, 1, 0, 0, 0], due: 1, errors: 1 });

    const { GET: stats } = await import("@/app/api/stats/route");
    const st = await (await stats(makeReq("/api/stats?language=latein&days=7", as("user-a")))).json();
    expect(st.streak).toEqual({ current: 1, longest: 1, practicedToday: true });
    expect(st.totals).toEqual({ attempts: 2, correct: 1 });
    expect(st.days).toHaveLength(7);
    expect(st.days.at(-1)).toMatchObject({ attempts: 2, correct: 1, vocabs: 2, boxes: [1, 1, 0, 0, 0] });
    expect(st.lessons).toEqual([expect.objectContaining({ id: lesson.id, count: 2, boxes: [1, 1, 0, 0, 0], attempts: 2, correct: 1 })]);
    expect((await stats(makeReq(`/api/stats?language=englisch&lessonId=${lesson.id}`, as("user-a")))).status).toBe(404);

    // Ein zweiter Benutzer sieht nichts vom Lernstand des ersten
    expect(await (await overview(makeReq("/api/overview?language=latein", as("user-b")))).json()).toMatchObject({
      total: 2,
      boxes: [2, 0, 0, 0, 0],
      due: 2,
      errors: 0,
      streak: { current: 0, longest: 0, practicedToday: false },
    });
    expect((await (await stats(makeReq("/api/stats?language=latein&days=7", as("user-b")))).json()).totals).toEqual({ attempts: 0, correct: 0 });

    // Ohne Pangolin-Benutzer: Meldung, keine Daten
    const users = await prisma.user.count();
    const anonymous = await answer(jsonReq("/x", "POST", { vocabId: servus.id, mode: "leitner", answers: {} }));
    expect(anonymous.status).toBe(403);
    expect(await prisma.user.count()).toBe(users);
    expect(await prisma.attempt.count()).toBe(2);

    const { DELETE: removeTextbook } = await import("@/app/api/textbooks/[id]/route");
    expect((await removeTextbook(makeReq("/x"), params({ id: tb.id }))).status).toBe(204);
    expect(await prisma.lesson.count()).toBe(0);
    expect(await prisma.vocab.count()).toBe(0);
    expect(await prisma.attempt.count()).toBe(0);
    expect(await prisma.progress.count()).toBe(0);
  });

  it("ALE-91: releases per lesson and user, admin view, reset and legacy assignment", async () => {
    const tb = await prisma.textbook.create({ data: { name: "Buch", language: "latein" } });
    const open = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Frei", releasedToAll: true } });
    const locked = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Gesperrt" } });
    expect(locked.releasedToAll).toBe(false);
    const v1 = await prisma.vocab.create({ data: { lessonId: open.id, term: "et", meanings: ["und"] } });
    const v2 = await prisma.vocab.create({ data: { lessonId: locked.id, term: "sed", meanings: ["aber"] } });

    const { GET: overview } = await import("@/app/api/overview/route");
    const { GET: practice } = await import("@/app/api/practice/route");
    const { POST: answer } = await import("@/app/api/practice/answer/route");
    const lessonNames = async (init: { headers: Record<string, string> }) =>
      (await (await overview(makeReq("/api/overview?language=latein", init))).json()).lessons.map((l: { name: string }) => l.name);

    // Lernende sehen nur Freigegebenes, Admins alles
    expect(await lessonNames(as("user-c"))).toEqual(["Frei"]);
    expect(await lessonNames(as("user-admin", "Admin"))).toEqual(["Frei", "Gesperrt"]);
    expect((await practice(makeReq(`/api/practice?language=latein&mode=test&lessonId=${locked.id}`, as("user-c")))).status).toBe(404);
    const hidden = await answer(jsonReq("/x", "POST", { vocabId: v2.id, mode: "leitner", answers: { meaning: "aber" } }, as("user-c")));
    expect(hidden.status).toBe(404);
    expect((await hidden.json()).details).toMatch(/nicht mehr verfügbar/);

    // Einzelfreigabe
    const userC = await prisma.user.findUniqueOrThrow({ where: { remoteUser: "user-c" } });
    const { PUT: release, DELETE: revoke } = await import("@/app/api/lessons/[id]/releases/[userId]/route");
    expect((await release(makeReq("/x", { method: "PUT" }), params({ id: locked.id, userId: userC.id }))).status).toBe(204);
    expect(await lessonNames(as("user-c"))).toEqual(["Frei", "Gesperrt"]);
    expect(await lessonNames(as("user-d"))).toEqual(["Frei"]);
    const ok = await answer(jsonReq("/x", "POST", { vocabId: v2.id, mode: "leitner", answers: { meaning: "aber" } }, as("user-c")));
    expect(await ok.json()).toMatchObject({ correct: true, box: 2 });

    // Entzug: unsichtbar, Lernstand bleibt
    expect((await revoke(makeReq("/x", { method: "DELETE" }), params({ id: locked.id, userId: userC.id }))).status).toBe(204);
    expect(await lessonNames(as("user-c"))).toEqual(["Frei"]);
    const { GET: stats } = await import("@/app/api/stats/route");
    const st = await (await stats(makeReq("/api/stats?language=latein", as("user-c")))).json();
    expect(st.lessons.map((l: { name: string }) => l.name)).toEqual(["Frei"]);
    expect(st.totals).toEqual({ attempts: 0, correct: 0 });
    expect(st.streak.practicedToday).toBe(true); // Lernserie zählt alle eigenen Antworten
    expect(await prisma.progress.findUnique({ where: { userId_vocabId: { userId: userC.id, vocabId: v2.id } } })).toMatchObject({ box: 2 });

    // Admin-Statistik eines Benutzers: alle Lektionen, nur seine Daten
    const { GET: userStats } = await import("@/app/api/users/[id]/stats/route");
    const adminView = await (await userStats(makeReq("/api/users/x/stats?language=latein"), params({ id: userC.id }))).json();
    expect(adminView.lessons.map((l: { name: string; attempts: number }) => [l.name, l.attempts])).toEqual([
      ["Frei", 0],
      ["Gesperrt", 1],
    ]);

    // Liste: fällig je nach Sichtbarkeit, Admin über alle Lektionen
    const { GET: listUsers } = await import("@/app/api/users/route");
    const list = await (await listUsers()).json();
    const byName = new Map(list.map((u: { remoteUser: string }) => [u.remoteUser, u]));
    expect(byName.get("user-c")).toMatchObject({ vocabs: 1, due: 1, hasProgress: true, legacy: false });
    expect(byName.get("user-admin")).toMatchObject({ vocabs: 2, due: 2, hasProgress: false, isAdmin: true });

    // Platzhalter zuordnen: nicht an Benutzer mit eigenem Stand, sonst verschieben
    await prisma.user.create({ data: { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand" } });
    await prisma.progress.create({ data: { userId: "legacy", vocabId: v1.id, box: 4, correctCount: 3 } });
    await prisma.attempt.create({ data: { userId: "legacy", vocabId: v1.id, mode: "leitner", correct: true, box: 4 } });
    const { POST: assign } = await import("@/app/api/users/[id]/legacy/route");
    expect((await assign(makeReq("/x", { method: "POST" }), params({ id: userC.id }))).status).toBe(409);
    const userD = await prisma.user.findUniqueOrThrow({ where: { remoteUser: "user-d" } });
    expect((await assign(makeReq("/x", { method: "POST" }), params({ id: userD.id }))).status).toBe(204);
    expect(await prisma.user.findUnique({ where: { id: "legacy" } })).toBeNull();
    expect(await (await overview(makeReq("/api/overview?language=latein", as("user-d")))).json()).toMatchObject({ boxes: [0, 0, 0, 1, 0] });
    expect((await assign(makeReq("/x", { method: "POST" }), params({ id: userD.id }))).status).toBe(404);

    // Zurücksetzen eines Benutzers: nur sein Stand, Freigaben bleiben
    await release(makeReq("/x", { method: "PUT" }), params({ id: locked.id, userId: userC.id }));
    const { DELETE: resetUser } = await import("@/app/api/users/[id]/progress/route");
    expect((await resetUser(makeReq("/x"), params({ id: userC.id }))).status).toBe(204);
    expect(await prisma.progress.count({ where: { userId: userC.id } })).toBe(0);
    expect(await prisma.attempt.count({ where: { userId: userC.id } })).toBe(0);
    expect(await prisma.progress.count({ where: { userId: userD.id } })).toBe(1);
    expect(await prisma.lessonRelease.count({ where: { userId: userC.id } })).toBe(1);

    // Vokabel löschen kaskadiert in den Lernstand
    await prisma.vocab.delete({ where: { id: v1.id } });
    expect(await prisma.progress.count()).toBe(0);

    // Alle zurücksetzen
    await prisma.progress.create({ data: { userId: userD.id, vocabId: v2.id } });
    const { DELETE: resetAll } = await import("@/app/api/users/progress/route");
    expect((await resetAll()).status).toBe(204);
    expect(await prisma.progress.count()).toBe(0);
    expect(await prisma.attempt.count()).toBe(0);
    expect(await prisma.user.count({ where: { remoteUser: { not: null } } })).toBeGreaterThan(0);
  });

  it("ALE-104: sort and lemma answers – visible words only, attempt and progress in erkennen, streak", async () => {
    const tb = await prisma.textbook.create({ data: { name: "Einordnen", language: "latein" } });
    const open = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Frei", releasedToAll: true } });
    const locked = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Gesperrt" } });
    const rosa = await prisma.vocab.create({ data: { lessonId: open.id, term: "rosa", meanings: ["Rose"], wordType: "noun", genus: "f" } });
    const via = await prisma.vocab.create({ data: { lessonId: open.id, term: "via", meanings: ["Weg"], wordType: "noun", genus: "f" } });
    const nunc = await prisma.vocab.create({ data: { lessonId: open.id, term: "nunc", meanings: ["jetzt"], wordType: "other" } });
    const hidden = await prisma.vocab.create({ data: { lessonId: locked.id, term: "tum", meanings: ["dann"], wordType: "other" } });
    const { POST: sort } = await import("@/app/api/grammar/sort/answer/route");
    const { POST: lemma } = await import("@/app/api/grammar/lemma/answer/route");
    const items = [
      { vocabId: rosa.id, form: "rosam", cell: "akk.sg" },
      { vocabId: rosa.id, form: "rosis", cell: "dat.pl" },
      { vocabId: via.id, form: "via", cell: "nom.sg" },
      { vocabId: nunc.id, form: "nunc", cell: null },
    ];
    const ok = await sort(jsonReq("/api/grammar/sort/answer", "POST", { skillKey: "subst.dat", items }, as("user-s1")));
    expect(ok.status).toBe(200);
    expect((await ok.json()).correct).toBe(true);
    const user = await prisma.user.findFirstOrThrow({ where: { remoteUser: "user-s1" } });
    expect(await prisma.grammarAttempt.findFirst({ where: { userId: user.id } })).toMatchObject({ taskType: "sort", skillKey: "subst.dat", vocabId: null, correct: true });
    const modes = await prisma.grammarProgress.findMany({ where: { userId: user.id }, orderBy: { skillKey: "asc" } });
    expect(modes.map((m) => [m.skillKey, m.mode, m.box])).toEqual([
      ["subst.akk", "erkennen", 2],
      ["subst.dat", "erkennen", 2],
      ["subst.dekl-a", "erkennen", 2],
      ["subst.nom", "erkennen", 2],
    ]);
    // Falle aus einer gesperrten Lektion: 404
    const withHidden = [...items.slice(0, 3), { vocabId: hidden.id, form: "tum", cell: null }];
    expect((await sort(jsonReq("/api/grammar/sort/answer", "POST", { skillKey: "subst.dat", items: withHidden }, as("user-s1")))).status).toBe(404);

    const l = await lemma(jsonReq("/api/grammar/lemma/answer", "POST", { skillKey: "subst.nom-akk", form: "vias", candidates: [rosa.id, via.id], lemma: rosa.id, meaning: rosa.id }, as("user-s1")));
    expect(await l.json()).toMatchObject({ correct: false, expected: [via.id], solution: "„vias“ gehört zu via – „Weg“." });
    expect(await prisma.grammarAttempt.count({ where: { userId: user.id } })).toBe(2);
    const stats = await (await (await import("@/app/api/stats/route")).GET(makeReq("/api/stats?language=latein", as("user-s1")))).json();
    expect(stats.streak.practicedToday).toBe(true);
    expect(stats.skills.find((r: { skillKey: string; mode: string }) => r.skillKey === "subst.akk" && r.mode === "erkennen")).toMatchObject({ box: 1, correct: 1, wrong: 1, due: true });
    // Wörter dieses Tests nicht in die folgenden Tests tragen (alle teilen sich die Datenbank)
    await prisma.textbook.delete({ where: { id: tb.id } });
  });

  it("ALE-99: form trainer – only released Latin words, stateless grading, streak, reset and legacy check", async () => {
    const tb = await prisma.textbook.create({ data: { name: "Grammatikbuch", language: "latein" } });
    const open = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Frei", releasedToAll: true } });
    const locked = await prisma.lesson.create({ data: { textbookId: tb.id, name: "Gesperrt" } });
    const puella = await prisma.vocab.create({ data: { lessonId: open.id, term: "puella", meanings: ["Mädchen"], wordType: "noun", genus: "f" } });
    const victor = await prisma.vocab.create({ data: { lessonId: open.id, term: "victor", meanings: ["Sieger"], wordType: "noun", genus: "m" } });
    const hidden = await prisma.vocab.create({ data: { lessonId: locked.id, term: "hortus", meanings: ["Garten"], wordType: "noun", genus: "m" } });

    const { GET: tasks } = await import("@/app/api/grammar/tasks/route");
    const { POST: answer } = await import("@/app/api/grammar/answer/route");
    const got = await (await tasks(makeReq("/api/grammar/tasks?topic=dativ", as("user-g1")))).json();
    expect(got.tasks.length).toBe(10);
    // ALE-104: auch Einordnen und Form → Lernform nur mit dem freigegebenen, übbaren Wort
    expect(new Set(got.tasks.flatMap(taskVocabIds))).toEqual(new Set([puella.id]));
    expect(await prisma.latinLexeme.findUnique({ where: { vocabId: victor.id } })).toMatchObject({ status: "unsure", reason: "Genitiv fehlt" });

    // Genitiv nachtragen: neu klassifiziert, danach übbar
    await prisma.vocab.update({ where: { id: victor.id }, data: { genitive: "victōris" } });
    const post = (body: object, user = "user-g1") => answer(jsonReq("/api/grammar/answer", "POST", body, as(user)));
    const res = await post({ vocabId: victor.id, taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "victoribus" });
    expect(await res.json()).toMatchObject({ correct: true });
    expect(await prisma.latinLexeme.findUnique({ where: { vocabId: victor.id } })).toMatchObject({ status: "ok", paradigm: "decl-kons", stem: "victor" });
    expect((await post({ vocabId: hidden.id, taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "hortis" })).status).toBe(404);

    const user = await prisma.user.findUniqueOrThrow({ where: { remoteUser: "user-g1" } });
    expect(await prisma.grammarAttempt.findMany({ where: { userId: user.id }, select: { skillKey: true, taskType: true, vocabId: true, features: true, correct: true } })).toEqual([
      { skillKey: "subst.dat", taskType: "build", vocabId: victor.id, features: { key: "dat.pl", answer: "victoribus" }, correct: true },
    ]);
    // ALE-101: Lernstand der getroffenen Fertigkeiten im Modus „bilden“ (Kasus + Deklination)
    const progressOf = () =>
      prisma.grammarProgress.findMany({ where: { userId: user.id }, select: { skillKey: true, mode: true, box: true, correctCount: true, wrongCount: true }, orderBy: [{ mode: "asc" }, { skillKey: "asc" }] });
    expect(await progressOf()).toEqual([
      { skillKey: "subst.dat", mode: "bilden", box: 2, correctCount: 1, wrongCount: 0 },
      { skillKey: "subst.dekl-kons", mode: "bilden", box: 2, correctCount: 1, wrongCount: 0 },
    ]);

    // Lernserie zählt die Grammatik-Antwort
    const { GET: overview } = await import("@/app/api/overview/route");
    expect((await (await overview(makeReq("/api/overview?language=englisch", as("user-g1")))).json()).streak).toMatchObject({ current: 1, practicedToday: true });

    // Platzhalter nicht an jemanden mit Grammatik-Antworten zuordnen
    await prisma.user.create({ data: { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand" } });
    const { POST: assign } = await import("@/app/api/users/[id]/legacy/route");
    expect((await assign(makeReq("/x", { method: "POST" }), params({ id: user.id }))).status).toBe(409);
    await prisma.user.delete({ where: { id: "legacy" } });

    // Zurücksetzen löscht die Grammatik-Antworten; Vokabel löschen setzt vocabId auf null bzw. löscht die Klassifikation
    await post({ vocabId: puella.id, taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg", "nom.pl"] });
    // ALE-101: mehrdeutige Form – beide Kasus und die a-Deklination im Modus „erkennen“
    expect((await progressOf()).filter((p) => p.mode === "erkennen")).toEqual([
      { skillKey: "subst.dat", mode: "erkennen", box: 2, correctCount: 1, wrongCount: 0 },
      { skillKey: "subst.dekl-a", mode: "erkennen", box: 2, correctCount: 1, wrongCount: 0 },
      { skillKey: "subst.nom", mode: "erkennen", box: 2, correctCount: 1, wrongCount: 0 },
    ]);
    // derselbe Tag: kein zweiter Aufstieg, ein Fehler setzt auf Fach 1
    await post({ vocabId: victor.id, taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "victoribus" });
    await post({ vocabId: victor.id, taskType: "build", skillKey: "subst.dat", key: "dat.sg", answer: "victore" });
    expect((await progressOf()).filter((p) => p.mode === "bilden")).toEqual([
      { skillKey: "subst.dat", mode: "bilden", box: 1, correctCount: 2, wrongCount: 1 },
      { skillKey: "subst.dekl-kons", mode: "bilden", box: 1, correctCount: 2, wrongCount: 1 },
    ]);
    await prisma.vocab.delete({ where: { id: puella.id } });
    expect(await prisma.latinLexeme.findUnique({ where: { vocabId: puella.id } })).toBeNull();
    expect(await prisma.grammarAttempt.count({ where: { userId: user.id, vocabId: null } })).toBe(1);
    const { DELETE: resetUser } = await import("@/app/api/users/[id]/progress/route");
    expect((await resetUser(makeReq("/x"), params({ id: user.id }))).status).toBe(204);
    expect(await prisma.grammarAttempt.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.grammarProgress.count({ where: { userId: user.id } })).toBe(0);

    await post({ vocabId: victor.id, taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "x" });
    expect(await prisma.grammarProgress.count()).toBeGreaterThan(0);
    const { DELETE: resetAll } = await import("@/app/api/users/progress/route");
    expect((await resetAll()).status).toBe(204);
    expect(await prisma.grammarAttempt.count()).toBe(0);
    expect(await prisma.grammarProgress.count()).toBe(0);
  });

  it("ALE-101: assigning the placeholder takes its form-trainer answers and progress along", async () => {
    const target = await prisma.user.create({ data: { remoteUser: "user-g2", displayName: "G2" } });
    await prisma.user.create({ data: { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand" } });
    await prisma.grammarAttempt.create({ data: { userId: "legacy", skillKey: "subst.dat", taskType: "build", correct: true } });
    await prisma.grammarProgress.create({ data: { userId: "legacy", skillKey: "subst.dat", mode: "bilden", box: 3 } });
    const { POST: assign } = await import("@/app/api/users/[id]/legacy/route");
    expect((await assign(makeReq("/x", { method: "POST" }), params({ id: target.id }))).status).toBe(204);
    expect(await prisma.grammarAttempt.count({ where: { userId: target.id } })).toBe(1);
    expect(await prisma.grammarProgress.findMany({ where: { userId: target.id }, select: { skillKey: true, mode: true, box: true } })).toEqual([{ skillKey: "subst.dat", mode: "bilden", box: 3 }]);
  });
});
