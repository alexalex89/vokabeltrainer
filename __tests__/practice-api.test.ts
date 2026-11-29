import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq, jsonReq, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  lesson: { findFirst: vi.fn() },
  attempt: { findMany: vi.fn(), create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/practice/route";
import { POST } from "@/app/api/practice/answer/route";

const SOLUTION_KEYS = ["term", "meanings", "stemForms", "genitive", "genus", "simplePast", "pastParticiple", "example"];

describe("GET /api/practice", () => {
  beforeEach(() => vi.clearAllMocks());

  it("validates language, mode and lessonId for test mode", async () => {
    expect((await GET(makeReq("/api/practice?language=french"))).status).toBe(400);
    expect((await GET(makeReq("/api/practice?language=latein&mode=foo"))).status).toBe(400);
    expect((await GET(makeReq("/api/practice?language=latein&mode=test"))).status).toBe(400);
  });

  it("returns 404 for a lesson of another language", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue(null);
    expect((await GET(makeReq("/api/practice?language=latein&mode=test&lessonId=x"))).status).toBe(404);
  });

  it("leitner: returns only due cards without solutions", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([
      vocabRow({ id: "due", box: 1 }),
      vocabRow({ id: "notdue", box: 3, lastAskedAt: new Date() }),
    ]);
    const res = await GET(makeReq("/api/practice?language=latein"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.cards.map((c: { id: string }) => c.id)).toEqual(["due"]);
    expect(Object.keys(body.cards[0]).sort()).toEqual(["fields", "id", "lessonName", "prompt", "wordType"]);
    for (const key of SOLUTION_KEYS) expect(body.cards[0]).not.toHaveProperty(key);
    expect(body.cards[0]).toMatchObject({ prompt: "servus", fields: ["meaning", "genitive", "genus"] });
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: { textbook: { language: "latein" } } });
  });

  it("leitner: filters by lesson when given", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l2" });
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow({ lessonId: "l2" })]);
    await GET(makeReq("/api/practice?language=latein&lessonId=l2"));
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lessonId: "l2" });
  });

  it("englisch: shows German meanings as prompt and never the English term", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([
      vocabRow({ term: "to go", meanings: ["gehen"], wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone", genitive: null, genus: null }),
    ]);
    const body = await (await GET(makeReq("/api/practice?language=englisch"))).json();
    expect(body.cards[0]).toMatchObject({ prompt: "gehen", fields: ["term", "simplePast", "pastParticiple"] });
    expect(JSON.stringify(body)).not.toMatch(/went|gone|to go/);
  });

  it("test: returns the whole lesson regardless of box, without limit", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l1" });
    mockPrisma.vocab.findMany.mockResolvedValue(
      Array.from({ length: 30 }, (_, i) => vocabRow({ id: `v${i}`, box: 5, lastAskedAt: new Date() })),
    );
    const body = await (await GET(makeReq("/api/practice?language=latein&mode=test&lessonId=l1"))).json();
    expect(body.cards).toHaveLength(30);
  });

  it("errors: filters attempts by lesson when given", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l2" });
    mockPrisma.attempt.findMany.mockResolvedValue([]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await GET(makeReq("/api/practice?language=latein&mode=errors&lessonId=l2"));
    expect(mockPrisma.attempt.findMany.mock.calls[0][0].where.vocab).toEqual({ lessonId: "l2" });
  });

  it("errors: ranks by recent wrong attempts", async () => {
    const now = Date.now();
    mockPrisma.attempt.findMany.mockResolvedValue([
      { vocabId: "a", correct: false, createdAt: new Date(now - 1000) },
      { vocabId: "b", correct: false, createdAt: new Date(now - 3000) },
      { vocabId: "b", correct: false, createdAt: new Date(now - 2000) },
    ]);
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow({ id: "a" }), vocabRow({ id: "b" })]);
    const body = await (await GET(makeReq("/api/practice?language=latein&mode=errors"))).json();
    expect(body.cards.map((c: { id: string }) => c.id)).toEqual(["b", "a"]);
  });
});

describe("POST /api/practice/answer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockResolvedValue([]);
    mockPrisma.vocab.update.mockReturnValue("update");
    mockPrisma.attempt.create.mockReturnValue("create");
  });

  const withLesson = (over = {}) => vocabRow({ lesson: { name: "L1", textbook: { language: "latein" } }, ...over });

  it("validates input", async () => {
    expect((await POST(jsonReq("/api/practice/answer", "POST", { mode: "leitner" }))).status).toBe(400);
    expect((await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode: "x" }))).status).toBe(400);
    expect((await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode: "test", answers: [] }))).status).toBe(400);
  });

  it("returns 404 for unknown vocab", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(null);
    expect((await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "x", mode: "test" }))).status).toBe(404);
  });

  it("leitner + correct: moves box up, sets lastAskedAt, logs attempt, returns solution", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(withLesson({ box: 2 }));
    const res = await POST(
      jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode: "leitner", answers: { meaning: "Diener", genitive: "servi", genus: "m" } }),
    );
    const body = await res.json();

    expect(body).toMatchObject({ correct: true, box: 3, solution: { term: "servus", genitive: "servī", example: "Servus laborat." } });
    const data = mockPrisma.vocab.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ box: 3, correctCount: { increment: 1 } });
    expect(data.lastAskedAt).toBeInstanceOf(Date);
    expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", mode: "leitner", correct: true, box: 3 } });
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(["update", "create"]);
  });

  it("leitner + wrong: back to box 1", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(withLesson({ box: 4 }));
    const body = await (
      await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode: "leitner", answers: { meaning: "Herr" } }))
    ).json();
    expect(body).toMatchObject({ correct: false, box: 1 });
    expect(mockPrisma.vocab.update.mock.calls[0][0].data).toMatchObject({ box: 1, wrongCount: { increment: 1 } });
    expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", mode: "leitner", correct: false, box: 1 } });
  });

  it("test and errors mode do not change box or lastAskedAt", async () => {
    for (const mode of ["test", "errors"]) {
      vi.clearAllMocks();
      mockPrisma.vocab.findUnique.mockResolvedValue(withLesson({ box: 4 }));
      const body = await (
        await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode, answers: { meaning: "Herr" } }))
      ).json();
      expect(body.box).toBe(4);
      const data = mockPrisma.vocab.update.mock.calls[0][0].data;
      expect(data).toEqual({ wrongCount: { increment: 1 } });
      expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", mode, correct: false, box: 4 } });
    }
  });
});
