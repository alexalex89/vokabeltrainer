import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, jsonReq, makeReq, params } from "./helpers";
import { fingerprint } from "@/lib/latin/classify";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn(), findFirst: vi.fn() },
  lesson: { findUnique: vi.fn() },
  latinLexeme: { findMany: vi.fn(), upsert: vi.fn() },
  grammarAttempt: { create: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as TASKS } from "@/app/api/grammar/tasks/route";
import { POST as ANSWER } from "@/app/api/grammar/answer/route";
import { GET as REPORT } from "@/app/api/lessons/[id]/grammar/route";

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
});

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
