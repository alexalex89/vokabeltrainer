import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, makeReq, jsonReq, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn(), findFirst: vi.fn() },
  lesson: { findFirst: vi.fn() },
  attempt: { findMany: vi.fn(), create: vi.fn() },
  progress: { upsert: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/practice/route";
import { POST } from "@/app/api/practice/answer/route";

const SOLUTION_KEYS = ["term", "meanings", "stemForms", "genitive", "genus", "simplePast", "pastParticiple", "example"];
const LEARNER = as("user-a");
/** Sichtbare Lektionen eines Lernenden ohne Admin-Rolle (ALE-91). */
// Benutzer ohne Klasse (ALE-97): für alle frei oder einzeln erzwungen frei, ohne erzwungene Sperre
const visibleFor = (userId: string) => ({ OR: [{ releases: { some: { userId, granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId, granted: false } } }] }] });
/** Lernstand des Benutzers an der Vokabel (Prisma-Include `progress`). */
const progress = (box: number, lastAskedAt: Date | null = null) => ({ progress: [{ box, lastAskedAt }] });

const get = (url: string, init: { headers: Record<string, string> } = LEARNER) => GET(makeReq(url, init));
const post = (body: unknown, init: { headers: Record<string, string> } = LEARNER) => POST(jsonReq("/api/practice/answer", "POST", body, init));

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
});

describe("GET /api/practice", () => {
  it("validates language, mode and lessonId for test mode", async () => {
    expect((await get("/api/practice?language=french")).status).toBe(400);
    expect((await get("/api/practice?language=latein&mode=foo")).status).toBe(400);
    expect((await get("/api/practice?language=latein&mode=test")).status).toBe(400);
  });

  it("without a Pangolin user: readable 403, no data read or written", async () => {
    const res = await GET(makeReq("/api/practice?language=latein"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "Forbidden", details: expect.stringMatching(/eigenes Konto/) });
    expect(mockPrisma.user.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("creates the user on first call from Remote-User and Remote-Name", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await get("/api/practice?language=latein", { headers: { "Remote-User": " user-a ", "Remote-Name": "Name A" } });
    expect(mockPrisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { remoteUser: "user-a" },
        create: { remoteUser: "user-a", displayName: "Name A", isAdmin: false },
      }),
    );
  });

  it("returns 404 for a lesson of another language or not released to the user", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue(null);
    expect((await get("/api/practice?language=latein&mode=test&lessonId=x")).status).toBe(404);
    expect(mockPrisma.lesson.findFirst.mock.calls[0][0].where).toEqual({ id: "x", ...visibleFor("u1"), textbook: { language: "latein" } });
  });

  it("leitner: returns only due cards of the own progress, without solutions", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([
      vocabRow({ id: "due", ...progress(1) }),
      vocabRow({ id: "notdue", ...progress(3, new Date()) }),
      vocabRow({ id: "new", progress: [] }), // noch nie geübt: Fach 1, fällig
    ]);
    const res = await get("/api/practice?language=latein");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.cards.map((c: { id: string }) => c.id)).toEqual(["due", "new"]);
    expect(Object.keys(body.cards[0]).sort()).toEqual(["fields", "id", "lessonName", "prompt", "wordType"]);
    for (const key of SOLUTION_KEYS) expect(body.cards[0]).not.toHaveProperty(key);
    expect(body.cards[0]).toMatchObject({ prompt: "servus", fields: ["meaning", "genitive", "genus"] });
    const args = mockPrisma.vocab.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ lesson: { ...visibleFor("u1"), textbook: { language: "latein" } } });
    expect(args.include.progress).toEqual({ where: { userId: "u1" } });
  });

  it("admins see all lessons of the language", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await get("/api/practice?language=latein", as("user-admin", "Admin"));
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: { textbook: { language: "latein" } } });
  });

  it("leitner: filters by lesson when given", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l2" });
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow({ lessonId: "l2", progress: [] })]);
    await get("/api/practice?language=latein&lessonId=l2");
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: { id: "l2", ...visibleFor("u1"), textbook: { language: "latein" } } });
  });

  it("englisch: shows German meanings as prompt and never the English term", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([
      vocabRow({ term: "to go", meanings: ["gehen"], wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone", genitive: null, genus: null, progress: [] }),
    ]);
    const body = await (await get("/api/practice?language=englisch")).json();
    expect(body.cards[0]).toMatchObject({ prompt: "gehen", fields: ["term", "simplePast", "pastParticiple"] });
    expect(JSON.stringify(body)).not.toMatch(/went|gone|to go/);
  });

  it("test: returns the whole lesson regardless of box, without limit", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l1" });
    mockPrisma.vocab.findMany.mockResolvedValue(Array.from({ length: 30 }, (_, i) => vocabRow({ id: `v${i}`, ...progress(5, new Date()) })));
    const body = await (await get("/api/practice?language=latein&mode=test&lessonId=l1")).json();
    expect(body.cards).toHaveLength(30);
  });

  it("errors: only own attempts, filtered by lesson when given", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue({ id: "l2" });
    mockPrisma.attempt.findMany.mockResolvedValue([]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await get("/api/practice?language=latein&mode=errors&lessonId=l2");
    const where = mockPrisma.attempt.findMany.mock.calls[0][0].where;
    expect(where.userId).toBe("u1");
    expect(where.vocab).toEqual({ lesson: { id: "l2", ...visibleFor("u1"), textbook: { language: "latein" } } });
  });

  it("errors: ranks by recent wrong attempts", async () => {
    const now = Date.now();
    mockPrisma.attempt.findMany.mockResolvedValue([
      { vocabId: "a", correct: false, createdAt: new Date(now - 1000) },
      { vocabId: "b", correct: false, createdAt: new Date(now - 3000) },
      { vocabId: "b", correct: false, createdAt: new Date(now - 2000) },
    ]);
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow({ id: "a", progress: [] }), vocabRow({ id: "b", progress: [] })]);
    const body = await (await get("/api/practice?language=latein&mode=errors")).json();
    expect(body.cards.map((c: { id: string }) => c.id)).toEqual(["b", "a"]);
  });
});

describe("POST /api/practice/answer", () => {
  beforeEach(() => {
    mockPrisma.$transaction.mockResolvedValue([]);
    mockPrisma.progress.upsert.mockReturnValue("progress");
    mockPrisma.attempt.create.mockReturnValue("create");
  });

  const withLesson = (over = {}) => vocabRow({ lesson: { name: "L1", textbook: { language: "latein" } }, progress: [], ...over });

  it("validates input", async () => {
    expect((await post({ mode: "leitner" })).status).toBe(400);
    expect((await post({ vocabId: "v1", mode: "x" })).status).toBe(400);
    expect((await post({ vocabId: "v1", mode: "test", answers: [] })).status).toBe(400);
  });

  it("without a Pangolin user: 403 and nothing written", async () => {
    const res = await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v1", mode: "leitner" }));
    expect(res.status).toBe(403);
    expect(mockPrisma.user.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 404 with a German message for unknown or not released vocab", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(null);
    const res = await post({ vocabId: "x", mode: "test" });
    expect(res.status).toBe(404);
    expect((await res.json()).details).toMatch(/nicht mehr verfügbar/);
    expect(mockPrisma.vocab.findFirst.mock.calls[0][0].where).toEqual({ id: "x", lesson: visibleFor("u1") });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("leitner + correct: moves the own box up, sets lastAskedAt, logs attempt with user, returns solution", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(withLesson(progress(2)));
    const res = await post({ vocabId: "v1", mode: "leitner", answers: { meaning: "Diener", genitive: "servi", genus: "m" } });
    const body = await res.json();

    expect(body).toMatchObject({ correct: true, box: 3, solution: { term: "servus", genitive: "servī", example: "Servus laborat." } });
    const args = mockPrisma.progress.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ userId_vocabId: { userId: "u1", vocabId: "v1" } });
    expect(args.update).toMatchObject({ box: 3, correctCount: { increment: 1 } });
    expect(args.update.lastAskedAt).toBeInstanceOf(Date);
    expect(args.create).toMatchObject({ userId: "u1", vocabId: "v1", box: 3, correctCount: 1, wrongCount: 0 });
    expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", userId: "u1", mode: "leitner", correct: true, box: 3 } });
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(["progress", "create"]);
  });

  it("first answer without progress starts from box 1", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(withLesson());
    const body = await (await post({ vocabId: "v1", mode: "leitner", answers: { meaning: "Diener", genitive: "servi", genus: "m" } })).json();
    expect(body.box).toBe(2);
  });

  it("leitner + wrong: back to box 1", async () => {
    mockPrisma.vocab.findFirst.mockResolvedValue(withLesson(progress(4)));
    const body = await (await post({ vocabId: "v1", mode: "leitner", answers: { meaning: "Herr" } })).json();
    expect(body).toMatchObject({ correct: false, box: 1 });
    expect(mockPrisma.progress.upsert.mock.calls[0][0].update).toMatchObject({ box: 1, wrongCount: { increment: 1 } });
    expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", userId: "u1", mode: "leitner", correct: false, box: 1 } });
  });

  it("test and errors mode do not change box or lastAskedAt", async () => {
    for (const mode of ["test", "errors"]) {
      vi.clearAllMocks();
      mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
      mockPrisma.vocab.findFirst.mockResolvedValue(withLesson(progress(4)));
      const body = await (await post({ vocabId: "v1", mode, answers: { meaning: "Herr" } })).json();
      expect(body.box).toBe(4);
      const args = mockPrisma.progress.upsert.mock.calls[0][0];
      expect(args.update).toEqual({ wrongCount: { increment: 1 } });
      expect(args.create).toEqual({ userId: "u1", vocabId: "v1", correctCount: 0, wrongCount: 1 });
      expect(mockPrisma.attempt.create).toHaveBeenCalledWith({ data: { vocabId: "v1", userId: "u1", mode, correct: false, box: 4 } });
    }
  });
});
