import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, jsonReq, makeReq, params } from "./helpers";
import { fingerprint } from "@/lib/latin/classify";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn(), findFirst: vi.fn() },
  lesson: { findUnique: vi.fn(), findMany: vi.fn() },
  lessonSkill: { upsert: vi.fn(), deleteMany: vi.fn() },
  latinLexeme: { findMany: vi.fn(), upsert: vi.fn() },
  grammarAttempt: { create: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as TASKS } from "@/app/api/grammar/tasks/route";
import { POST as ANSWER } from "@/app/api/grammar/answer/route";
import { GET as REPORT } from "@/app/api/lessons/[id]/grammar/route";
import { GET as TOPICS } from "@/app/api/grammar/topics/route";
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

const answer = (body: unknown, init = LEARNER) => ANSWER(jsonReq("/api/grammar/answer", "POST", body, init));

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
  mockPrisma.latinLexeme.findMany.mockResolvedValue([]);
  mockPrisma.latinLexeme.upsert.mockResolvedValue({});
  mockPrisma.grammarAttempt.create.mockResolvedValue({});
  // Standard: keine Lektion mit Fertigkeiten → Übergang, alles frei wie vor ALE-100
  mockPrisma.lesson.findMany.mockResolvedValue([]);
});

/** ALE-100: sichtbare Latein-Lektionen mit ihren Fertigkeiten (jede Liste = eine Lektion). */
const lessonsWith = (...lists: string[][]) => mockPrisma.lesson.findMany.mockResolvedValue(lists.map((l) => ({ skills: l.map((skillKey) => ({ skillKey })) })));

describe("GET /api/grammar/tasks", () => {
  it("validates the topic and needs a Pangolin user", async () => {
    expect((await TASKS(makeReq("/api/grammar/tasks?topic=x", LEARNER))).status).toBe(400);
    const res = await TASKS(makeReq("/api/grammar/tasks?topic=dativ"));
    expect(res.status).toBe(403);
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("only uses verbs and nouns from visible Latin lessons and only usable words", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare, victor]);
    const res = await TASKS(makeReq("/api/grammar/tasks?topic=gemischt", LEARNER));
    expect(res.status).toBe(200);
    const { tasks } = await res.json();
    expect(tasks).toHaveLength(10);
    for (const t of tasks) expect(["v1", "v2"]).toContain(t.vocabId);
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
        { id: "v3", term: "victor", status: "unsure", reason: "Genitiv fehlt" },
        { id: "v6", term: "aqua frīgida", status: "excluded", reason: "Ausdruck aus mehreren Wörtern" },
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
    expect(mockPrisma.lesson.findMany).toHaveBeenCalledWith({ where: visibleLatin, select: { skills: { select: { skillKey: true } } } });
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
    mockPrisma.vocab.findMany.mockResolvedValue([puella, ambulare]);
    const { tasks } = await (await TASKS(makeReq("/api/grammar/tasks?topic=gemischt", LEARNER))).json();
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      expect(t.vocabId).toBe("v1"); // Verben: keine Person frei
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
