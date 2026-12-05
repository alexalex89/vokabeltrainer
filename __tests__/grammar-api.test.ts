import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, jsonReq, makeReq, params, taskVocabIds } from "./helpers";
import { fingerprint } from "@/lib/latin/classify";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn() },
  lesson: { findUnique: vi.fn(), findMany: vi.fn() },
  lessonSkill: { upsert: vi.fn(), deleteMany: vi.fn() },
  latinLexeme: { findMany: vi.fn(), upsert: vi.fn() },
  grammarAttempt: { create: vi.fn() },
  grammarProgress: { findMany: vi.fn(), upsert: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as TASKS } from "@/app/api/grammar/tasks/route";
import { POST as ANSWER } from "@/app/api/grammar/answer/route";
import { GET as REPORT } from "@/app/api/lessons/[id]/grammar/route";
import { GET as TOPICS } from "@/app/api/grammar/topics/route";
import { GET as DUE } from "@/app/api/grammar/due/route";
import { PUT as CONFIRM } from "@/app/api/vocabs/[id]/lexeme/route";
import { GET as LOOKUP } from "@/app/api/grammar/lookup/route";
import { GET as LESSON } from "@/app/api/grammar/lesson/route";
import { GET as SENTENCES } from "@/app/api/grammar/sentences/route";
import { POST as SENTENCE_ANSWER } from "@/app/api/grammar/sentences/answer/route";
import { POST as SORT_ANSWER } from "@/app/api/grammar/sort/answer/route";
import { POST as LEMMA_ANSWER } from "@/app/api/grammar/lemma/answer/route";
import { ADMIN_CHANGED_REASON } from "@/lib/latin/lexemes";
import { GET as LESSON_SKILLS } from "@/app/api/lessons/[id]/skills/route";
import { PUT as SKILL_ON, DELETE as SKILL_OFF } from "@/app/api/lessons/[id]/skills/[skillKey]/route";

/** ALE-99: Formentrainer-API mit eigenen Beispielwörtern. */
const LEARNER = as("user-a");
const word = (id: string, term: string, over: Record<string, unknown> = {}) => ({
  id,
  term,
  meanings: ["x"],
  stemForms: null,
  genitive: null,
  genus: null,
  wordType: "noun",
  ...over,
});
const puella = word("v1", "puella", { genus: "f" });
const ambulare = word("v2", "ambulāre", { wordType: "verb", stemForms: "ambulō" });
const victor = word("v3", "victor", { genus: "m" }); // ohne Genitiv: unsicher
const saepe = word("v4", "saepe", { wordType: "other" });
const visibleLatin = {
  OR: [{ releases: { some: { userId: "u1", granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId: "u1", granted: false } } }] }],
  textbook: { language: "latein" },
};

/** ALE-104: wie Prisma – Formentrainer-Wörter (verb/noun), Fallen (other) oder bestimmte IDs, je nach Abfrage. */
const serveVocabs = (...vocabs: ReturnType<typeof word>[]) =>
  mockPrisma.vocab.findMany.mockImplementation(async (args?: { where: { wordType?: unknown; id?: { in: string[] } } }) => {
    const w = args?.where ?? {};
    if (w.id) return vocabs.filter((v) => w.id!.in.includes(v.id));
    if (w.wordType === "other") return vocabs.filter((v) => v.wordType === "other");
    return vocabs.filter((v) => v.wordType !== "other");
  });

const answer = (body: unknown, init = LEARNER) => ANSWER(jsonReq("/api/grammar/answer", "POST", body, init));

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
  mockPrisma.latinLexeme.findMany.mockResolvedValue([]);
  mockPrisma.latinLexeme.upsert.mockResolvedValue({});
  mockPrisma.grammarAttempt.create.mockResolvedValue({});
  mockPrisma.grammarProgress.findMany.mockResolvedValue([]);
  mockPrisma.grammarProgress.upsert.mockResolvedValue({});
  mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma));
  // Standard: keine Lektion mit Fertigkeiten → Übergang, alles frei wie vor ALE-100
  mockPrisma.lesson.findMany.mockResolvedValue([]);
});

/** ALE-100: sichtbare Latein-Lektionen mit ihren Fertigkeiten (jede Liste = eine Lektion). */
const lessonsWith = (...lists: string[][]) =>
  mockPrisma.lesson.findMany.mockResolvedValue(
    lists.map((l, i) => ({ id: `l${i + 1}`, name: `Lektion ${i + 1}`, textbookId: "b1", textbook: { name: "Buch" }, skills: l.map((skillKey) => ({ skillKey })) })),
  );
/** ALE-102: eine Abfrage für Freischaltung und „neu in Lektion X“, in der Reihenfolge der Startseite. */
const LATIN_LESSONS_QUERY = {
  where: visibleLatin,
  orderBy: [{ textbook: { name: "asc" } }, { position: "asc" }, { createdAt: "asc" }],
  select: { id: true, name: true, textbookId: true, textbook: { select: { name: true } }, skills: { select: { skillKey: true } } },
};

describe("GET /api/grammar/tasks", () => {
  it("validates the topic and needs a Pangolin user", async () => {
    expect((await TASKS(makeReq("/api/grammar/tasks?topic=x", LEARNER))).status).toBe(400);
    const res = await TASKS(makeReq("/api/grammar/tasks?topic=dativ"));
    expect(res.status).toBe(403);
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("only uses verbs and nouns from visible Latin lessons and only usable words", async () => {
    serveVocabs(puella, ambulare, victor);
    const res = await TASKS(makeReq("/api/grammar/tasks?topic=gemischt", LEARNER));
    expect(res.status).toBe(200);
    const { tasks } = await res.json();
    expect(tasks).toHaveLength(10);
    for (const t of tasks) for (const id of taskVocabIds(t)) expect(["v1", "v2"]).toContain(id);
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: visibleLatin, wordType: { in: ["verb", "noun"] } });
    // Klassifikation wird gespeichert, auch für das unsichere Wort
    expect(mockPrisma.latinLexeme.upsert).toHaveBeenCalledTimes(3);
    expect(mockPrisma.latinLexeme.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { vocabId: "v3" }, create: expect.objectContaining({ status: "unsure", reason: "Genitiv fehlt" }) }),
    );
  });

  it("does not rewrite up-to-date classifications", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([puella]);
    mockPrisma.latinLexeme.findMany.mockResolvedValue([
      { vocabId: "v1", status: "ok", reason: null, paradigm: "decl-a", stem: "puell", flags: [], source: "auto", fingerprint: fingerprint(puella) },
    ]);
    const { tasks } = await (await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER))).json();
    expect(tasks.length).toBeGreaterThan(0);
    expect(mockPrisma.latinLexeme.upsert).not.toHaveBeenCalled();
  });

  it("reclassifies when the fingerprint changed", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([victor]);
    mockPrisma.latinLexeme.findMany.mockResolvedValue([
      { vocabId: "v3", status: "ok", reason: null, paradigm: "decl-kons", stem: "victor", flags: [], source: "auto", fingerprint: "old" },
    ]);
    const { tasks } = await (await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER))).json();
    expect(tasks).toEqual([]);
    expect(mockPrisma.latinLexeme.upsert.mock.calls[0][0].update).toMatchObject({ status: "unsure", fingerprint: fingerprint(victor) });
  });

  it("an admin-confirmed word becomes unsure again after a change", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([victor]);
    mockPrisma.latinLexeme.findMany.mockResolvedValue([
      { vocabId: "v3", status: "ok", reason: null, paradigm: "decl-kons", stem: "victor", flags: [], source: "admin", fingerprint: "old" },
    ]);
    await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER));
    expect(mockPrisma.latinLexeme.upsert.mock.calls[0][0].update).toMatchObject({ status: "unsure", reason: "Nach der Bestätigung geändert" });
  });

  it("ignores a parallel insert of the same classification", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([puella]);
    mockPrisma.latinLexeme.upsert.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    expect((await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER))).status).toBe(200);
  });
});

describe("POST /api/grammar/answer", () => {
  beforeEach(() => mockPrisma.vocab.findFirst.mockResolvedValue(puella));

  it("grades identify (all readings) and logs the attempt", async () => {
    const res = await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg", "nom.pl"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ correct: true, expected: ["dat.sg", "nom.pl"] });
    expect(mockPrisma.vocab.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "v1", lesson: visibleLatin } }));
    expect(mockPrisma.grammarAttempt.create).toHaveBeenCalledWith({
      data: { userId: "u1", skillKey: "subst.dat", taskType: "identify", vocabId: "v1", features: { key: "dat.sg", answer: ["dat.sg", "nom.pl"] }, correct: true },
    });
  });

  it("ALE-101: writes the progress of all hit skills in the task's mode, inside the transaction", async () => {
    await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg"] });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    // mehrdeutige Form puellae: Dat. Sg. und Nom. Pl. – ein Fehler trifft beide Kasus und die a-Deklination
    const upserts = mockPrisma.grammarProgress.upsert.mock.calls.map((c) => c[0]);
    expect(upserts.map((u) => u.where.userId_skillKey_mode)).toEqual([
      { userId: "u1", skillKey: "subst.nom", mode: "erkennen" },
      { userId: "u1", skillKey: "subst.dat", mode: "erkennen" },
      { userId: "u1", skillKey: "subst.dekl-a", mode: "erkennen" },
    ]);
    expect(upserts[0].create).toMatchObject({ box: 1, wrongCount: 1, correctCount: 0, lastWrongAt: expect.any(Date) });
  });

  it("ALE-101: build from the topic choice counts for bilden even while erkennen is in box 1", async () => {
    mockPrisma.grammarProgress.findMany.mockResolvedValue([]);
    await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "puellis" });
    const upserts = mockPrisma.grammarProgress.upsert.mock.calls.map((c) => c[0]);
    expect(upserts.map((u) => [u.where.userId_skillKey_mode.skillKey, u.where.userId_skillKey_mode.mode])).toEqual([
      ["subst.dat", "bilden"],
      ["subst.dekl-a", "bilden"],
    ]);
    expect(upserts[0].create).toMatchObject({ box: 2, correctCount: 1 });
    expect(mockPrisma.grammarProgress.findMany).toHaveBeenCalledWith({ where: { userId: "u1", mode: "bilden", skillKey: { in: ["subst.dat", "subst.dekl-a"] } } });
  });

  it("ALE-101: existing progress is moved on, not reset", async () => {
    mockPrisma.grammarProgress.findMany.mockResolvedValue([
      { userId: "u1", skillKey: "subst.dat", mode: "bilden", box: 3, correctCount: 4, wrongCount: 1, lastAskedAt: new Date("2020-01-01T10:00:00Z"), lastWrongAt: null },
    ]);
    await answer({ vocabId: "v1", taskType: "chain", skillKey: "subst.dat", key: "dat.pl", answer: "puellis" });
    const dat = mockPrisma.grammarProgress.upsert.mock.calls.map((c) => c[0]).find((u) => u.where.userId_skillKey_mode.skillKey === "subst.dat");
    expect(dat.update).toMatchObject({ box: 4, correctCount: 5, wrongCount: 1 });
  });

  it("partial identify is wrong", async () => {
    const body = await (await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg"] })).json();
    expect(body.correct).toBe(false);
    expect(mockPrisma.grammarAttempt.create.mock.calls[0][0].data.correct).toBe(false);
  });

  it("grades build without macrons and diagnoses other forms", async () => {
    expect(await (await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "PUELLIS" })).json()).toMatchObject({ correct: true });
    const wrong = await (await answer({ vocabId: "v1", taskType: "chain", skillKey: "subst.nom-akk", key: "akk.sg", answer: "puella" })).json();
    expect(wrong).toMatchObject({ correct: false, solution: "puellam", diagnosis: expect.stringMatching(/Nom\. Sg\./) });
    expect(wrong.table).toHaveLength(6);
  });

  it("404 for words outside the visible Latin lessons, nothing logged", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(null);
    const res = await answer({ vocabId: "vx", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "x" });
    expect(res.status).toBe(404);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("409 for words that are not usable (anymore), nothing logged", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(victor);
    const res = await answer({ vocabId: "v3", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "x" });
    expect(res.status).toBe(409);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("validates the body and the fit to the word", async () => {
    const base = { vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "x" };
    for (const bad of [
      { ...base, vocabId: "" },
      { ...base, taskType: "guess" },
      { ...base, skillKey: "subst.gen" },
      { ...base, key: "gen.sg" },
      { ...base, answer: "x".repeat(101) },
      { ...base, answer: ["dat.pl"] },
      { ...base, taskType: "identify", answer: "dat.pl" },
      { ...base, taskType: "identify", answer: ["dat.pl", "dat.pl"] },
      { ...base, skillKey: "verb.praesens" }, // passt nicht zum Substantiv
      { ...base, key: "1sg" },
      { ...base, taskType: "identify", answer: ["1sg"] },
    ]) {
      expect((await answer(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("rejects singular keys for Pluralwörter", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(word("v5", "dīvitiae", { genus: "f" }));
    expect((await answer({ vocabId: "v5", taskType: "build", skillKey: "subst.dat", key: "dat.sg", answer: "x" })).status).toBe(400);
    expect((await answer({ vocabId: "v5", taskType: "identify", skillKey: "subst.dat", key: "dat.pl", answer: ["dat.pl", "abl.pl"] })).status).toBe(400);
    expect((await answer({ vocabId: "v5", taskType: "identify", skillKey: "subst.dat", key: "dat.pl", answer: ["dat.sg"] })).status).toBe(200);
  });

  it("without a Pangolin user: 403, nothing logged", async () => {
    expect((await ANSWER(jsonReq("/api/grammar/answer", "POST", { vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "x" }))).status).toBe(403);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });
});

describe("GET /api/lessons/[id]/grammar", () => {
  it("lists skipped words with reason, other words only as a count", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "latein" } });
    mockPrisma.vocab.findMany.mockResolvedValue([puella, victor, saepe, word("v6", "aqua frīgida", { genus: "f" })]);
    const body = await (await REPORT(makeReq("/x"), params({ id: "l1" }))).json();
    expect(body).toEqual({
      applicable: true,
      usable: 1,
      other: 1,
      skipped: [
        { id: "v3", term: "victor", status: "unsure", reason: "Genitiv fehlt", wordType: "noun", genus: "m", genitive: null, stemForms: null },
        { id: "v6", term: "aqua frīgida", status: "excluded", reason: "Ausdruck aus mehreren Wörtern", wordType: "noun", genus: "f", genitive: null, stemForms: null },
      ],
    });
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lessonId: "l1" });
  });

  it("is not applicable for other languages; 404 for unknown lessons", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "englisch" } });
    expect(await (await REPORT(makeReq("/x"), params({ id: "l1" }))).json()).toEqual({ applicable: false });
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await REPORT(makeReq("/x"), params({ id: "lx" }))).status).toBe(404);
  });
});

describe("ALE-100: Freischaltung der Grammatik", () => {
  it("reads the skills of exactly the visible Latin lessons, fresh on every request", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([puella]);
    await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER));
    expect(mockPrisma.lesson.findMany).toHaveBeenCalledWith(LATIN_LESSONS_QUERY);
    mockPrisma.vocab.findFirst.mockResolvedValue(puella);
    await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "puellis" });
    expect(mockPrisma.lesson.findMany).toHaveBeenCalledTimes(2);
  });

  it("Übergang: a visible lesson without skills keeps everything free (puellae is Dat. Sg. and Nom. Pl.)", async () => {
    lessonsWith(["subst.nom"], []);
    mockPrisma.vocab.findFirst.mockResolvedValue(puella);
    const body = await (await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg", "nom.pl"] })).json();
    expect(body).toMatchObject({ correct: true, expected: ["dat.sg", "nom.pl"] });
    expect((await (await TOPICS(makeReq("/api/grammar/topics", LEARNER))).json()).topics).toEqual(["dativ", "esse-posse", "verben", "nom-akk", "gemischt"]);
  });

  it("strict: a locked topic gives an empty round with locked, without loading words", async () => {
    lessonsWith(["subst.nom-akk"]);
    const res = await TASKS(makeReq("/api/grammar/tasks?topic=dativ", LEARNER));
    expect(await res.json()).toEqual({ tasks: [], locked: true });
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("strict: tasks only target unlocked features and chips show only those", async () => {
    lessonsWith(["subst.nom-akk"], ["verb.konj-a"]);
    serveVocabs(puella, ambulare);
    const { tasks } = await (await TASKS(makeReq("/api/grammar/tasks?topic=gemischt", LEARNER))).json();
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      for (const id of taskVocabIds(t)) expect(id).toBe("v1"); // Verben: keine Person frei
      if (t.type === "sort" || t.type === "lemma") continue;
      if (t.type === "identify") expect(t.chips).toEqual(["nom.sg", "akk.sg", "nom.pl", "akk.pl"]);
      if (t.type !== "chain") expect(t.key.startsWith("dat.")).toBe(false);
      if (t.type === "chain") expect(t.steps.every((s: { key: string }) => !s.key.startsWith("dat."))).toBe(true);
    }
    expect((await (await TOPICS(makeReq("/api/grammar/topics", LEARNER))).json()).topics).toEqual(["nom-akk", "gemischt"]);
  });

  it("strict: before the dative puellae is only Nom. Pl. (alle antippen) and the table has no dative", async () => {
    lessonsWith(["subst.nom-akk"]);
    mockPrisma.vocab.findFirst.mockResolvedValue(puella);
    const right = await (await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.nom-akk", key: "nom.pl", answer: ["nom.pl"] })).json();
    expect(right).toMatchObject({ correct: true, expected: ["nom.pl"], solution: "„puellae“ ist Nom. Pl." });
    expect(right.table.map((r: { key: string }) => r.key)).toEqual(["nom.sg", "akk.sg", "nom.pl", "akk.pl"]);
    const wrong = await (await answer({ vocabId: "v1", taskType: "identify", skillKey: "subst.nom-akk", key: "nom.pl", answer: ["nom.pl", "dat.sg"] })).json();
    expect(wrong.correct).toBe(false);
  });

  it("strict: a locked feature, word class or topic in an answer is 409 and nothing is logged", async () => {
    lessonsWith(["subst.nom-akk", "subst.dekl-o"]);
    mockPrisma.vocab.findFirst.mockResolvedValue(puella);
    // Thema Dativ gesperrt
    expect((await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "puellis" })).status).toBe(409);
    // a-Deklination gesperrt (nur o-Deklination angehakt)
    expect((await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.nom-akk", key: "akk.sg", answer: "puellam" })).status).toBe(409);
    lessonsWith(["subst.nom", "subst.dat"]);
    // Merkmal Akk. gesperrt
    const res = await answer({ vocabId: "v1", taskType: "build", skillKey: "subst.nom-akk", key: "akk.sg", answer: "puellam" });
    expect(res.status).toBe(409);
    expect((await res.json()).details).toMatch(/nicht freigeschaltet/);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("strict, only esse/posse: esse is graded with all six persons, regular verbs stay locked", async () => {
    lessonsWith(["verb.esse-posse"]);
    const esse = word("v7", "esse", { wordType: "verb", stemForms: "sum" });
    mockPrisma.vocab.findFirst.mockResolvedValue(esse);
    const res = await answer({ vocabId: "v7", taskType: "build", skillKey: "verb.esse-posse", key: "3pl", answer: "sunt" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ correct: true });
    mockPrisma.vocab.findFirst.mockResolvedValue(ambulare);
    expect((await answer({ vocabId: "v2", taskType: "build", skillKey: "verb.praesens", key: "3pl", answer: "ambulant" })).status).toBe(409);
    expect((await (await TOPICS(makeReq("/api/grammar/topics", LEARNER))).json()).topics).toEqual(["esse-posse", "gemischt"]);
  });

  it("GET /api/grammar/topics needs a Pangolin user", async () => {
    expect((await TOPICS(makeReq("/api/grammar/topics"))).status).toBe(403);
    expect(mockPrisma.lesson.findMany).not.toHaveBeenCalled();
  });
});

describe("ALE-100: /api/lessons/[id]/skills", () => {
  const latin = (skills: string[]) => ({ textbook: { language: "latein" }, skills: skills.map((skillKey) => ({ skillKey })) });

  it("lists the ticked skills in catalog order, unknown keys dropped", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(latin(["subst.dat", "subst.gen", "subst.nom"]));
    const res = await LESSON_SKILLS(makeReq("/x"), params({ id: "l1" }));
    expect(await res.json()).toEqual({ skills: ["subst.nom", "subst.dat"] });
  });

  it("404 for unknown lessons, 400 for other languages", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await LESSON_SKILLS(makeReq("/x"), params({ id: "lx" }))).status).toBe(404);
    expect((await SKILL_ON(makeReq("/x", { method: "PUT" }), params({ id: "lx", skillKey: "subst.dat" }))).status).toBe(404);
    mockPrisma.lesson.findUnique.mockResolvedValue({ textbook: { language: "englisch" }, skills: [] });
    expect((await LESSON_SKILLS(makeReq("/x"), params({ id: "l1" }))).status).toBe(400);
    expect((await SKILL_ON(makeReq("/x", { method: "PUT" }), params({ id: "l1", skillKey: "subst.dat" }))).status).toBe(400);
    expect(mockPrisma.lessonSkill.upsert).not.toHaveBeenCalled();
  });

  it("PUT ticks a skill (idempotent), DELETE unticks it; unknown keys are 400", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValueOnce(latin([])).mockResolvedValueOnce(latin(["subst.dat"]));
    const on = await SKILL_ON(makeReq("/x", { method: "PUT" }), params({ id: "l1", skillKey: "subst.dat" }));
    expect(await on.json()).toEqual({ skills: ["subst.dat"] });
    expect(mockPrisma.lessonSkill.upsert).toHaveBeenCalledWith({
      where: { lessonId_skillKey: { lessonId: "l1", skillKey: "subst.dat" } },
      create: { lessonId: "l1", skillKey: "subst.dat" },
      update: {},
    });
    mockPrisma.lesson.findUnique.mockResolvedValueOnce(latin(["subst.dat"])).mockResolvedValueOnce(latin([]));
    const off = await SKILL_OFF(makeReq("/x", { method: "DELETE" }), params({ id: "l1", skillKey: "subst.dat" }));
    expect(await off.json()).toEqual({ skills: [] });
    expect(mockPrisma.lessonSkill.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1", skillKey: "subst.dat" } });
    expect((await SKILL_ON(makeReq("/x", { method: "PUT" }), params({ id: "l1", skillKey: "subst.gen" }))).status).toBe(400);
  });
});

describe("ALE-101: GET /api/grammar/due", () => {
  it("needs a Pangolin user", async () => {
    expect((await DUE(makeReq("/api/grammar/due"))).status).toBe(403);
  });

  it("builds a round from the user's progress, only unlocked grammar, only erkennen for new units", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare]);
    const body = await (await DUE(makeReq("/api/grammar/due", LEARNER))).json();
    expect(mockPrisma.grammarProgress.findMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(body.tasks).toHaveLength(10);
    for (const t of body.tasks) {
      expect(t).toMatchObject({ type: "identify", vocabId: "v1", skillKey: "subst.nom-akk" });
      expect(t.key).toMatch(/^nom\./);
      expect(t).not.toHaveProperty("solution");
    }
  });

  it("explains an empty round: nothing due", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella]);
    const now = new Date();
    mockPrisma.grammarProgress.findMany.mockResolvedValue(
      ["erkennen", "bilden"].flatMap((mode) =>
        ["subst.nom", "subst.dekl-a"].map((skillKey) => ({ userId: "u1", skillKey, mode, box: 5, correctCount: 3, wrongCount: 0, lastAskedAt: now, lastWrongAt: null })),
      ),
    );
    expect(await (await DUE(makeReq("/api/grammar/due", LEARNER))).json()).toEqual({ tasks: [], reason: "nothing-due" });
  });

  it("explains an empty round: no words", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    expect(await (await DUE(makeReq("/api/grammar/due", LEARNER))).json()).toEqual({ tasks: [], reason: "no-words" });
  });
});

describe("ALE-101: PUT /api/vocabs/[id]/lexeme (Admin bestätigt ein unsicheres Wort)", () => {
  const latinVocab = (v: Record<string, unknown>, language = "latein") => ({ ...v, lesson: { textbook: { language } } });
  const confirm = (id: string, body: unknown) => CONFIRM(jsonReq(`/api/vocabs/${id}/lexeme`, "PUT", body), params({ id }));
  const rex = word("v7", "rēx", { genus: "m" }); // kons. Deklination ohne Genitiv: unsicher

  it("stores paradigm, stem and flags with source admin and the current fingerprint", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(rex));
    const res = await confirm("v7", { paradigm: "decl-kons", stem: "Rēg" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", reason: null, paradigm: "decl-kons", stem: "reg", flags: [] });
    const data = { status: "ok", reason: null, paradigm: "decl-kons", stem: "reg", flags: [], source: "admin", fingerprint: fingerprint(rex) };
    expect(mockPrisma.latinLexeme.upsert).toHaveBeenLastCalledWith({ where: { vocabId: "v7" }, create: { vocabId: "v7", ...data }, update: data });
  });

  it("then the word is practised; after a change of the vocab it is unsure again", async () => {
    const stored = { vocabId: "v7", status: "ok", reason: null, paradigm: "decl-kons", stem: "reg", flags: [], source: "admin", fingerprint: fingerprint(rex) };
    mockPrisma.latinLexeme.findMany.mockResolvedValue([stored]);
    mockPrisma.vocab.findFirst.mockResolvedValue(rex);
    expect(await (await answer({ vocabId: "v7", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "regibus" })).json()).toMatchObject({ correct: true });

    const changed = { ...rex, term: "rēx, rēgis" };
    mockPrisma.vocab.findFirst.mockResolvedValue(changed);
    expect((await answer({ vocabId: "v7", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "regibus" })).status).toBe(409);
    expect(mockPrisma.latinLexeme.upsert).toHaveBeenLastCalledWith(expect.objectContaining({ update: expect.objectContaining({ status: "unsure", reason: ADMIN_CHANGED_REASON }) }));
  });

  it("uses the suggested stem when none is given; 400 when there is none", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v8", "thermae", { genus: "f", genitive: "-ārum" })));
    expect(await (await confirm("v8", { paradigm: "decl-a", flags: ["pluralOnly"] })).json()).toMatchObject({ stem: "therm", flags: ["pluralOnly"] });
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(rex));
    const res = await confirm("v7", { paradigm: "decl-kons" });
    expect(res.status).toBe(400);
    expect((await res.json()).details).toMatch(/Stamm/);
  });

  it("posse ignores a given stem", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v9", "posse", { wordType: "verb", stemForms: "potest" })));
    // posse mit 3. P. Sg. ist eindeutig – unsicher ist es hier nur über eine veraltete, früher bestätigte Zeile
    mockPrisma.latinLexeme.findMany.mockResolvedValue([{ vocabId: "v9", status: "ok", reason: null, paradigm: "posse", stem: "", flags: [], source: "admin", fingerprint: "alt" }]);
    expect(await (await confirm("v9", { paradigm: "posse", stem: "xyz" })).json()).toMatchObject({ paradigm: "posse", stem: "" });
  });

  it("validates the body: paradigm, stem, flags", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(rex));
    for (const body of [null, {}, { paradigm: "decl-u" }, { paradigm: "decl-kons", stem: 5 }, { paradigm: "decl-kons", stem: "x".repeat(101) }, { paradigm: "decl-kons", flags: ["feminine"] }, { paradigm: "decl-kons", flags: ["neuter", "neuter"] }]) {
      expect((await confirm("v7", body)).status).toBe(400);
    }
    expect(mockPrisma.latinLexeme.upsert).not.toHaveBeenCalled();
  });

  it("checks the fit to the word: paradigm of the right word type, flags only for nouns, stem only letters", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(rex));
    expect((await confirm("v7", { paradigm: "conj-a", stem: "reg" })).status).toBe(400);
    expect((await confirm("v7", { paradigm: "decl-kons", stem: "re g" })).status).toBe(400);
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v12", "mare", { genus: "n" })));
    expect((await confirm("v12", { paradigm: "decl-a", stem: "mar", flags: ["neuter"] })).status).toBe(400);
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v10", "currere", { wordType: "verb", stemForms: "currit" })));
    expect((await confirm("v10", { paradigm: "decl-a", stem: "curr" })).status).toBe(400);
    expect((await confirm("v10", { paradigm: "conj-kons", stem: "curr", flags: ["neuter"] })).status).toBe(400);
    expect(await (await confirm("v10", { paradigm: "conj-kons" })).json()).toMatchObject({ paradigm: "conj-kons", stem: "curr" });
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(saepe));
    expect((await confirm("v4", { paradigm: "decl-a", stem: "saep" })).status).toBe(400);
  });

  it("only unsure words: usable and excluded ones are 409, freshly classified", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(puella));
    expect((await confirm("v1", { paradigm: "decl-a", stem: "puell" })).status).toBe(409);
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v6", "aqua frīgida", { genus: "f" })));
    expect((await confirm("v6", { paradigm: "decl-a", stem: "aqu" })).status).toBe(409);
    expect(mockPrisma.latinLexeme.upsert).not.toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ source: "admin" }) }));
  });

  it("404 for unknown vocabs, 400 for other languages", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(null);
    expect((await confirm("vx", { paradigm: "decl-a", stem: "x" })).status).toBe(404);
    mockPrisma.vocab.findUnique.mockResolvedValue(latinVocab(word("v11", "house", { genus: null }), "englisch"));
    expect((await confirm("v11", { paradigm: "decl-a", stem: "x" })).status).toBe(400);
  });
});

describe("ALE-101: GET /api/grammar/lookup (Nachschlagen)", () => {
  const lookup = (query = "") => LOOKUP(makeReq(`/api/grammar/lookup${query}`, LEARNER));

  it("needs a Pangolin user and reads only the visible Latin lessons", async () => {
    expect((await LOOKUP(makeReq("/api/grammar/lookup"))).status).toBe(403);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await lookup();
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toMatchObject({ lesson: visibleLatin });
  });

  it("lists usable words with an unlocked word class and the rules of the unlocked skills", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, victor]);
    const body = await (await lookup()).json();
    // ambulare: Verben gesperrt; victor: unsicher
    expect(body.words).toEqual([{ vocabId: "v1", term: "puella", meanings: ["x"], paradigm: "a-Deklination" }]);
    expect(body.rules.map((r: { key: string }) => r.key)).toEqual(["subst.nom", "subst.dekl-a"]);
  });

  it("shows the form table of a word only with unlocked features, and its rules", async () => {
    lessonsWith(["subst.nom", "subst.dat", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella]);
    const body = await (await lookup("?vocabId=v1")).json();
    expect(body.word).toMatchObject({ vocabId: "v1", term: "puella", paradigm: "a-Deklination" });
    expect(body.table.map((r: { key: string }) => r.key)).toEqual(["nom.sg", "dat.sg", "nom.pl", "dat.pl"]);
    expect(body.rules.map((r: { key: string }) => r.key)).toEqual(["subst.nom", "subst.dat", "subst.dekl-a"]);
    expect(JSON.stringify(body)).not.toMatch(/Akk\./);
  });

  it("ALE-102: the overview has pattern tables, only with unlocked rows and paradigms", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    const { patterns } = await (await lookup()).json();
    expect(patterns).toEqual([
      {
        id: "pattern:amica",
        paradigm: "decl-a",
        label: "a-Deklination",
        term: "amīca",
        meaning: "Freundin",
        irregular: false,
        isNew: false,
        rows: [
          { key: "nom.sg", stem: "amic", ending: "a", isNew: false },
          { key: "nom.pl", stem: "amic", ending: "ae", isNew: false },
        ],
      },
    ]);
  });

  it("404 for words that are not visible, not usable or of a locked word class", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, victor]);
    for (const id of ["vx", "v2", "v3"]) expect((await lookup(`?vocabId=${id}`)).status).toBe(404);
  });
});

describe("ALE-102: GET /api/grammar/lesson (Grammatik einer Lektion)", () => {
  const lesson = (lessonId: string, init = LEARNER) => LESSON(makeReq(`/api/grammar/lesson?lessonId=${lessonId}`, init));
  const json = async (lessonId: string) => (await lesson(lessonId)).json();
  const ids = (list: { id?: string; key?: string; vocabId?: string }[]) => list.map((x) => x.id ?? x.key ?? x.vocabId);

  it("400 without lessonId, 403 without a Pangolin user", async () => {
    expect((await LESSON(makeReq("/api/grammar/lesson", LEARNER))).status).toBe(400);
    expect((await LESSON(makeReq("/api/grammar/lesson?lessonId=l1"))).status).toBe(403);
    expect(mockPrisma.lesson.findMany).not.toHaveBeenCalled();
  });

  it("404 for lessons the user does not see or that are not Latin – one query over the visible Latin lessons", async () => {
    lessonsWith(["subst.dat"]);
    const res = await lesson("hidden");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ details: expect.stringMatching(/nicht freigeschaltet/) });
    expect(mockPrisma.lesson.findMany).toHaveBeenCalledWith(LATIN_LESSONS_QUERY);
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("admins see all Latin lessons", async () => {
    lessonsWith(["subst.dat"]);
    await lesson("l1", as("admin-a", "Admin"));
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].where).toEqual({ textbook: { language: "latein" } });
  });

  it("a lesson without skills: 200 with a hint and nothing else", async () => {
    lessonsWith(["subst.nom-akk", "subst.dekl-a"], []);
    expect(await json("l2")).toEqual({
      lesson: { id: "l2", name: "Lektion 2", textbookName: "Buch" },
      reason: "no-skills",
      skills: [],
      tables: [],
      examples: [],
      topics: [],
    });
  });

  it("a lesson that brings nothing new: 200 with a hint, no tables, no practice", async () => {
    // mit eigener Deklination: ohne sie brächte subst.nom per Rückfallregel alle Deklinationen neu mit
    lessonsWith(["subst.nom-akk", "subst.dekl-a"], ["subst.nom", "subst.dekl-a"]);
    const body = await json("l2");
    expect(body).toMatchObject({ reason: "nothing-new", skills: [], tables: [], examples: [], topics: [] });
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("the dative lesson: new rule, marked rows, examples only from this lesson, practice topic Dativ", async () => {
    lessonsWith(["subst.nom-akk", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons"], ["subst.dat"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare]);
    const body = await json("l2");
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lessonId: "l2", wordType: { in: ["verb", "noun"] } });
    expect(body.reason).toBeNull();
    expect(ids(body.skills)).toEqual(["subst.dat"]);
    expect(ids(body.tables)).toEqual(["pattern:amica", "pattern:hortus", "pattern:templum", "pattern:victor", "pattern:corpus"]);
    expect(body.tables[0].rows.filter((r: { isNew: boolean }) => r.isNew).map((r: { key: string }) => r.key)).toEqual(["dat.sg", "dat.pl"]);
    // ambulare: Verben gesperrt, also kein Beispiel
    expect(ids(body.examples)).toEqual(["v1"]);
    expect(body.examples[0].table.map((r: { key: string }) => r.key)).toEqual(["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"]);
    // ALE-106: Art für „Deklination (Nomen)“ / „Konjugation (Verben)“
    expect(body.examples[0].kind).toBe("noun");
    expect(body.topics).toEqual(["dativ"]);
  });

  it("ALE-106: a verb lesson marks its example as a verb", async () => {
    lessonsWith(["subst.nom-akk", "subst.dekl-a"], ["verb.praesens", "verb.konj-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare]);
    const body = await json("l2");
    expect(body.examples.map((e: { term: string; kind: string }) => [e.term, e.kind])).toEqual([[ambulare.term, "verb"]]);
  });

  it("verbs earlier, then a dative lesson: no verb table, no verb example, no verb topic", async () => {
    lessonsWith(["verb.praesens", "verb.konj-a"], ["subst.dat"]);
    mockPrisma.vocab.findMany.mockResolvedValue([ambulare, puella]);
    const body = await json("l2");
    expect(body.tables.every((t: { paradigm: string }) => t.paradigm.startsWith("decl-"))).toBe(true);
    expect(ids(body.examples)).toEqual(["v1"]);
    expect(body.topics).toEqual(["dativ"]);
  });

  it("a lesson whose earlier lesson has no skills: the skill-less lesson does not count as everything", async () => {
    lessonsWith([], ["verb.esse-posse"]);
    const body = await json("l2");
    expect(body.reason).toBeNull();
    expect(ids(body.skills)).toEqual(["verb.esse-posse"]);
    // Übergang für den Lernenden: alles frei – die Lektionsseite zeigt trotzdem nur, was L2 neu bringt
    expect(ids(body.tables)).toEqual(["pattern:esse", "pattern:posse"]);
    expect(body.topics).toEqual(["esse-posse"]);
  });

  it("earlier means earlier in the same textbook: the first lesson of a second book is not nothing-new", async () => {
    mockPrisma.lesson.findMany.mockResolvedValue([
      { id: "a1", name: "Lektion 1", textbookId: "bA", textbook: { name: "Buch A" }, skills: [{ skillKey: "subst.nom-akk" }, { skillKey: "subst.dekl-a" }] },
      { id: "b1", name: "Lektion 1", textbookId: "bB", textbook: { name: "Buch B" }, skills: [{ skillKey: "subst.nom-akk" }, { skillKey: "subst.dekl-a" }] },
    ]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    const body = await json("b1");
    expect(body.reason).toBeNull();
    expect(body.lesson).toEqual({ id: "b1", name: "Lektion 1", textbookName: "Buch B" });
    expect(ids(body.skills)).toEqual(["subst.nom", "subst.akk", "subst.dekl-a"]);
    expect(body.tables[0].isNew).toBe(true);
  });

  it("locked grammar does not leak: only a-declension and nominative unlocked", async () => {
    lessonsWith(["subst.nom", "subst.dekl-a"]);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, word("v5", "hortus", { genus: "m", genitive: "hortī" })]);
    const body = await json("l1");
    expect(ids(body.tables)).toEqual(["pattern:amica"]);
    expect(ids(body.examples)).toEqual(["v1"]);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/dat\.|akk\.|Dat\.|Akk\./);
    expect(text).not.toMatch(/o-Deklination|konsonantische|Konjugation|esse/);
    expect(body.topics).toEqual(["nom-akk"]);
  });
});

describe("ALE-103: Satzaufgaben (/api/grammar/sentences)", () => {
  const hortus = word("v5", "hortus", { genus: "m", genitive: "hortī" });
  const L1 = ["subst.nom", "subst.dekl-a", "subst.dekl-o", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat"];
  const L2 = ["subst.akk", "satz.akk-objekt"];
  const sentence = [
    { vocabId: "v5", form: "hortum" },
    { vocabId: "v1", form: "puella" },
    { vocabId: "v2", form: "ambulat" },
  ];
  const post = (body: unknown, init = LEARNER) => SENTENCE_ANSWER(jsonReq("/api/grammar/sentences/answer", "POST", body, init));
  const akk = (indices: number[]) => ({ exercise: "akkusativ", words: sentence, answer: { indices } });

  beforeEach(() => mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, hortus]));

  it("GET validates the exercise and needs a Pangolin user", async () => {
    expect((await SENTENCES(makeReq("/api/grammar/sentences?exercise=x", LEARNER))).status).toBe(400);
    expect((await SENTENCES(makeReq("/api/grammar/sentences?exercise=praedikat"))).status).toBe(403);
  });

  it("GET: locked exercise gives an empty round with locked, without loading words", async () => {
    lessonsWith(L1);
    const res = await SENTENCES(makeReq("/api/grammar/sentences?exercise=akkusativ", LEARNER));
    expect(await res.json()).toEqual({ tasks: [], locked: true });
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("GET: sentences from visible Latin words only, without solutions", async () => {
    lessonsWith(L1, L2);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, hortus, victor]);
    const { tasks } = await (await SENTENCES(makeReq("/api/grammar/sentences?exercise=akkusativ", LEARNER))).json();
    expect(tasks).toHaveLength(10);
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: visibleLatin, wordType: { in: ["verb", "noun"] } });
    for (const t of tasks) {
      expect(t).toMatchObject({ type: "sentence", exercise: "akkusativ", skillKey: "satz.akk-objekt", roles: ["subjekt", "praedikat", "akk-objekt"] });
      expect(t.words).toHaveLength(3);
      for (const w of t.words) {
        expect(["v1", "v2", "v5"]).toContain(w.vocabId); // victor ist unsicher
        expect(Object.keys(w).sort()).toEqual(["form", "meanings", "term", "vocabId"]);
      }
    }
  });

  it("topics lists the unlocked sentence exercises", async () => {
    lessonsWith(L1, L2);
    expect(await (await TOPICS(makeReq("/api/grammar/topics", LEARNER))).json()).toEqual({ topics: ["verben", "nom-akk", "gemischt"], sentences: ["praedikat", "akkusativ", "satzglieder"] });
  });

  it("POST grades on the server, logs the attempt and records progress in erkennen", async () => {
    lessonsWith(L1, L2);
    const res = await post(akk([0]));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      correct: true,
      solution: "Akkusativ: „hortum“ (Akk. Sg.).",
      words: [
        { form: "hortum", role: "akk-objekt", analysis: "Akk. Sg." },
        { form: "puella", role: "subjekt", analysis: "Nom. Sg." },
        { form: "ambulat", role: "praedikat", analysis: "3. Pers. Sg." },
      ],
    });
    expect(mockPrisma.vocab.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["v5", "v1", "v2"] }, lesson: visibleLatin } }));
    expect(mockPrisma.grammarAttempt.create).toHaveBeenCalledWith({
      data: { userId: "u1", skillKey: "satz.akk-objekt", taskType: "sentence-akkusativ", vocabId: null, features: { words: sentence, answer: { exercise: "akkusativ", indices: [0] } }, correct: true },
    });
    const upserts = mockPrisma.grammarProgress.upsert.mock.calls.map((c) => c[0].where.userId_skillKey_mode);
    expect(upserts).toEqual([{ userId: "u1", skillKey: "satz.akk-objekt", mode: "erkennen" }]);
  });

  it("POST wrong answers count too; satzglieder hits the object skills as well", async () => {
    lessonsWith(L1, L2);
    expect(await (await post(akk([1]))).json()).toMatchObject({ correct: false });
    expect(mockPrisma.grammarAttempt.create.mock.calls[0][0].data.correct).toBe(false);
    vi.clearAllMocks();
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
    mockPrisma.latinLexeme.findMany.mockResolvedValue([]);
    mockPrisma.grammarProgress.findMany.mockResolvedValue([]);
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma));
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, hortus]);
    lessonsWith(L1, L2);
    const r = await (await post({ exercise: "satzglieder", words: sentence, answer: { roles: ["akk-objekt", "subjekt", "praedikat"] } })).json();
    expect(r.correct).toBe(true);
    const skills = mockPrisma.grammarProgress.upsert.mock.calls.map((c) => c[0].where.userId_skillKey_mode.skillKey);
    expect(skills).toEqual(["satz.subjekt-praedikat", "satz.akk-objekt"]);
  });

  it("POST answers and logs the generated forms, not the client's spelling", async () => {
    lessonsWith(L1, L2);
    const body = await (await post({ ...akk([0]), words: [{ vocabId: "v5", form: "HORTUM" }, ...sentence.slice(1)] })).json();
    expect(body).toMatchObject({ correct: true, solution: "Akkusativ: „hortum“ (Akk. Sg.)." });
    expect(body.words[0].form).toBe("hortum");
    expect(mockPrisma.grammarAttempt.create.mock.calls[0][0].data.features.words[0]).toEqual({ vocabId: "v5", form: "hortum" });
  });

  it("POST 404 for a word the learner does not see, 409 for a word that is not usable", async () => {
    lessonsWith(L1, L2);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare]);
    expect((await post(akk([0]))).status).toBe(404);
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, { ...victor, id: "v5" }]);
    const res = await post(akk([0]));
    expect(res.status).toBe(409);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("POST 409 when the unlock changed (exercise or form locked), without logging", async () => {
    lessonsWith(L1);
    const res = await post(akk([0]));
    expect(res.status).toBe(409);
    expect((await res.json()).details).toMatch(/nicht freigeschaltet/);
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  it("POST 400 for invalid bodies and sentences that are not grammatical", async () => {
    lessonsWith(L1, L2);
    for (const body of [
      { exercise: "x", words: sentence, answer: { indices: [0] } },
      { exercise: "akkusativ", words: sentence.slice(0, 1), answer: { indices: [0] } },
      { exercise: "akkusativ", words: [...sentence, sentence[0]], answer: { indices: [0] } },
      { exercise: "akkusativ", words: sentence, answer: { indices: [3] } },
      { exercise: "praedikat", words: sentence, answer: { index: 2, numerus: "du" } },
      { exercise: "satzglieder", words: sentence, answer: { roles: ["subjekt"] } },
      // keine Form des Wortes
      { exercise: "akkusativ", words: [{ vocabId: "v5", form: "hortas" }, ...sentence.slice(1)], answer: { indices: [0] } },
      // Kongruenz verletzt
      { exercise: "akkusativ", words: [sentence[0], sentence[1], { vocabId: "v2", form: "ambulant" }], answer: { indices: [0] } },
      // Akkusativ-Übung ohne Akkusativ
      { exercise: "akkusativ", words: sentence.slice(1), answer: { indices: [0] } },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });
});

describe("ALE-104: Einordnen und Form → Lernform", () => {
  const amica = word("v6", "amīca", { genus: "f", meanings: ["Freundin"] });
  const girl = { ...puella, meanings: ["Mädchen"] };
  const et = word("v7", "et", { wordType: "other" });
  const phrase = word("v8", "et … et", { wordType: "other" });
  const sortPost = (body: unknown, init = LEARNER) => SORT_ANSWER(jsonReq("/api/grammar/sort/answer", "POST", body, init));
  const lemmaPost = (body: unknown, init = LEARNER) => LEMMA_ANSWER(jsonReq("/api/grammar/lemma/answer", "POST", body, init));
  const items = [
    { vocabId: "v1", form: "puella", cell: "nom.sg" },
    { vocabId: "v1", form: "puellam", cell: "akk.sg" },
    { vocabId: "v1", form: "puellis", cell: "dat.pl" },
    { vocabId: "v4", form: "saepe", cell: null },
  ];
  const progress = () => mockPrisma.grammarProgress.upsert.mock.calls.map((c) => [c[0].where.userId_skillKey_mode.skillKey, c[0].where.userId_skillKey_mode.mode, c[0].create.wrongCount === 1 ? "falsch" : "richtig"]);

  beforeEach(() => serveVocabs(girl, ambulare, victor, saepe, amica, et, phrase));

  it("GET tasks: traps only from visible Latin words of type other, single words; no solution in sort or lemma tasks", async () => {
    const seen = { sort: 0, lemma: 0 };
    for (let i = 0; i < 6; i++) {
      const { tasks } = await (await TASKS(makeReq("/api/grammar/tasks?topic=gemischt", LEARNER))).json();
      for (const t of tasks) {
        if (t.type === "sort") {
          seen.sort++;
          expect(Object.keys(t).sort()).toEqual(["cells", "id", "items", "skillKey", "type"]);
          for (const item of t.items) {
            expect(Object.keys(item).sort()).toEqual(["form", "vocabId"]);
            expect(["v1", "v2", "v4", "v6", "v7"]).toContain(item.vocabId); // nie das unsichere Wort, nie „et … et“
          }
        }
        if (t.type === "lemma") {
          seen.lemma++;
          expect(Object.keys(t).sort()).toEqual(["form", "id", "lemmas", "meanings", "skillKey", "type"]);
        }
      }
    }
    expect(seen.sort + seen.lemma).toBeGreaterThan(0);
    expect(mockPrisma.vocab.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { lesson: visibleLatin, wordType: "other" } }));
  });

  it("sort: grades on the server, logs the attempt and records each skill in erkennen", async () => {
    const res = await sortPost({ skillKey: "subst.dat", items });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.correct).toBe(true);
    expect(body.items).toEqual([
      { vocabId: "v1", form: "puella", correct: true, expected: ["nom.sg"] },
      { vocabId: "v1", form: "puellam", correct: true, expected: ["akk.sg"] },
      { vocabId: "v1", form: "puellis", correct: true, expected: ["dat.pl"] },
      { vocabId: "v4", form: "saepe", correct: true, expected: [] },
    ]);
    expect(mockPrisma.vocab.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["v1", "v4"] }, lesson: visibleLatin } }));
    expect(mockPrisma.grammarAttempt.create).toHaveBeenCalledWith({
      data: { userId: "u1", skillKey: "subst.dat", taskType: "sort", vocabId: null, features: { items: items.map(({ vocabId, form, cell }) => ({ vocabId, form, cell })) }, correct: true },
    });
    expect(progress()).toEqual([
      ["subst.nom", "erkennen", "richtig"],
      ["subst.akk", "erkennen", "richtig"],
      ["subst.dat", "erkennen", "richtig"],
      ["subst.dekl-a", "erkennen", "richtig"],
    ]);
  });

  it("sort: a wrong tile makes its skills wrong; a misplaced trap only the overall result", async () => {
    const wrongTile = items.map((i) => (i.form === "puellam" ? { ...i, cell: "nom.sg" } : i));
    expect((await (await sortPost({ skillKey: "subst.dat", items: wrongTile })).json()).correct).toBe(false);
    expect(progress()).toEqual([
      ["subst.akk", "erkennen", "falsch"],
      ["subst.dekl-a", "erkennen", "falsch"],
      ["subst.nom", "erkennen", "richtig"],
      ["subst.dat", "erkennen", "richtig"],
    ]);
    mockPrisma.grammarProgress.upsert.mockClear();
    const wrongTrap = items.map((i) => (i.vocabId === "v4" ? { ...i, cell: "dat.sg" } : i));
    const body = await (await sortPost({ skillKey: "subst.dat", items: wrongTrap })).json();
    expect(body.correct).toBe(false);
    expect(body.items[3]).toEqual({ vocabId: "v4", form: "saepe", correct: false, expected: [] });
    expect(progress().every((p) => p[2] === "richtig")).toBe(true);
  });

  it("sort: ambiguous forms may go into any of their cells, several tiles per cell", async () => {
    const two = [
      { vocabId: "v1", form: "puellae", cell: "nom.pl" },
      { vocabId: "v6", form: "amicae", cell: "dat.sg" },
      { vocabId: "v6", form: "amica", cell: "nom.sg" },
      { vocabId: "v1", form: "puella", cell: "nom.sg" },
    ];
    expect((await (await sortPost({ skillKey: "subst.dat", items: two })).json()).correct).toBe(true);
  });

  it("sort: invisible words 404, unusable words 409, nonsense 400, locked grammar 409", async () => {
    serveVocabs(girl, saepe); // v6 nicht sichtbar
    expect((await sortPost({ skillKey: "subst.dat", items: [...items.slice(0, 3), { vocabId: "v6", form: "amica", cell: "nom.sg" }] })).status).toBe(404);
    serveVocabs(girl, saepe, victor);
    expect((await sortPost({ skillKey: "subst.dat", items: [...items, { vocabId: "v3", form: "victor", cell: "nom.sg" }] })).status).toBe(409);
    // Falle mit fremder Schreibweise, Form eines anderen Wortes, Verb-Zelle bei Substantiven, falsches Thema
    expect((await sortPost({ skillKey: "subst.dat", items: [...items.slice(0, 3), { vocabId: "v4", form: "nunc", cell: null }] })).status).toBe(400);
    expect((await sortPost({ skillKey: "subst.dat", items: [...items.slice(0, 3), { vocabId: "v1", form: "puellum", cell: "akk.sg" }] })).status).toBe(400);
    expect((await sortPost({ skillKey: "subst.dat", items: [...items.slice(0, 3), { vocabId: "v4", form: "saepe", cell: "3sg" }] })).status).toBe(400);
    expect((await sortPost({ skillKey: "verb.praesens", items })).status).toBe(400);
    for (const body of [null, { skillKey: "x", items }, { skillKey: "subst.dat", items: items.slice(0, 2) }, { skillKey: "subst.dat", items: [...items, items[0]] }, { skillKey: "subst.dat", items: [...items.slice(0, 3), { vocabId: "v4", form: "saepe", cell: "gen.sg" }] }]) {
      expect((await sortPost(body)).status).toBe(400);
    }
    serveVocabs(girl, saepe);
    lessonsWith(["subst.nom-akk"]);
    expect((await sortPost({ skillKey: "subst.nom-akk", items })).status).toBe(409); // puellis: Dativ gesperrt
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });

  const lemmaBody = { skillKey: "subst.nom-akk", form: "puellam", candidates: ["v6", "v1"], lemma: "v1", meaning: "v1" };

  it("lemma: grades on the server and records the skills of the word the form belongs to", async () => {
    const res = await lemmaPost(lemmaBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ correct: true, expected: ["v1"], solution: "„puellam“ gehört zu puella – „Mädchen“." });
    expect(mockPrisma.grammarAttempt.create).toHaveBeenCalledWith({
      data: { userId: "u1", skillKey: "subst.nom-akk", taskType: "lemma", vocabId: "v1", features: { form: "puellam", candidates: ["v6", "v1"], lemma: "v1", meaning: "v1" }, correct: true },
    });
    expect(progress()).toEqual([
      ["subst.akk", "erkennen", "richtig"],
      ["subst.dekl-a", "erkennen", "richtig"],
    ]);
  });

  it("lemma: logs the form without macrons", async () => {
    await lemmaPost({ ...lemmaBody, form: "Puellām" });
    expect(mockPrisma.grammarAttempt.create.mock.calls[0][0].data.features.form).toBe("puellam");
  });

  it("lemma: wrong lemma or wrong meaning is wrong", async () => {
    expect((await (await lemmaPost({ ...lemmaBody, lemma: "v6", meaning: "v6" })).json()).correct).toBe(false);
    expect((await (await lemmaPost({ ...lemmaBody, meaning: "v6" })).json()).correct).toBe(false);
    expect(progress().every((p) => p[2] === "falsch")).toBe(true);
  });

  it("lemma: 404 invisible, 409 unusable or locked, 400 nonsense", async () => {
    serveVocabs(girl);
    expect((await lemmaPost(lemmaBody)).status).toBe(404);
    serveVocabs(girl, amica, victor, saepe);
    expect((await lemmaPost({ ...lemmaBody, candidates: ["v3", "v1"] })).status).toBe(409);
    expect((await lemmaPost({ ...lemmaBody, candidates: ["v4", "v1"] })).status).toBe(409);
    expect((await lemmaPost({ ...lemmaBody, form: "puellum" })).status).toBe(400);
    expect((await lemmaPost({ ...lemmaBody, skillKey: "verb.praesens" })).status).toBe(400);
    for (const body of [null, { ...lemmaBody, candidates: ["v1"] }, { ...lemmaBody, lemma: "v9" }, { ...lemmaBody, candidates: ["v1", "v1"] }, { ...lemmaBody, form: "x".repeat(101) }]) {
      expect((await lemmaPost(body)).status).toBe(400);
    }
    lessonsWith(["subst.nom"]);
    expect((await lemmaPost({ ...lemmaBody, skillKey: "subst.nom-akk" })).status).toBe(409); // Akkusativ gesperrt
    expect(mockPrisma.grammarAttempt.create).not.toHaveBeenCalled();
  });
});
