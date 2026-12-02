import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, makeReq, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn() },
  lesson: { findFirst: vi.fn() },
  attempt: { create: vi.fn() },
  progress: { upsert: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/study/route";

const LEARNER = as("user-a");
/** Sichtbare Lektionen eines Lernenden ohne Admin-Rolle (ALE-91). */
// Benutzer ohne Klasse (ALE-97): für alle frei oder einzeln erzwungen frei, ohne erzwungene Sperre
const visibleFor = (userId: string) => ({ OR: [{ releases: { some: { userId, granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId, granted: false } } }] }] });
const get = (url: string, init: { headers: Record<string, string> } = LEARNER) => GET(makeReq(url, init));
const lesson = { id: "l1", name: "Lektion 1", textbook: { name: "Buch A" } };

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
});

describe("GET /api/study (ALE-96)", () => {
  it("validates language and lessonId", async () => {
    expect((await get("/api/study?language=french&lessonId=l1")).status).toBe(400);
    expect((await get("/api/study?language=latein")).status).toBe(400);
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("without a Pangolin user: readable 403, no data", async () => {
    const res = await GET(makeReq("/api/study?language=latein&lessonId=l1"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "Forbidden", details: expect.stringMatching(/eigenes Konto/) });
    expect(mockPrisma.lesson.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("locked, missing or other-language lesson: 404 with a readable message and no vocabs", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue(null);
    const res = await get("/api/study?language=latein&lessonId=x");
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Not found", details: expect.stringMatching(/nicht freigeschaltet/) });
    expect(body).not.toHaveProperty("vocabs");
    expect(mockPrisma.lesson.findFirst.mock.calls[0][0].where).toEqual({ id: "x", ...visibleFor("u1"), textbook: { language: "latein" } });
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
  });

  it("admins may open every lesson of the language", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue(lesson);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    await get("/api/study?language=latein&lessonId=l1", as("user-admin", "Admin"));
    expect(mockPrisma.lesson.findFirst.mock.calls[0][0].where).toEqual({ id: "l1", textbook: { language: "latein" } });
  });

  it("returns the whole lesson in book order with solutions, and changes no progress", async () => {
    mockPrisma.lesson.findFirst.mockResolvedValue(lesson);
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow({ id: "a" }), vocabRow({ id: "b", term: "et", meanings: "und", wordType: "other", genitive: null, genus: null, example: null })]);
    const res = await get("/api/study?language=latein&lessonId=l1");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lesson).toEqual({ id: "l1", name: "Lektion 1", textbookName: "Buch A" });
    expect(body.vocabs.map((v: { id: string }) => v.id)).toEqual(["a", "b"]);
    expect(body.vocabs[0]).toMatchObject({ term: "servus", meanings: ["Sklave", "Diener"], genitive: "servī", genus: "m", example: "Servus laborat." });
    expect(body.vocabs[1].meanings).toEqual(["und"]);
    expect(body.vocabs[0]).not.toHaveProperty("box");
    const args = mockPrisma.vocab.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ lessonId: "l1" });
    expect(args.orderBy).toEqual([{ position: "asc" }, { createdAt: "asc" }]);
    expect(args).not.toHaveProperty("include");
    expect(mockPrisma.progress.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.attempt.create).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("server error: 500", async () => {
    mockPrisma.lesson.findFirst.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await get("/api/study?language=latein&lessonId=l1")).status).toBe(500);
  });
});
