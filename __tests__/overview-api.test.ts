import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn() },
  attempt: { findMany: vi.fn() },
  lesson: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/overview/route";

describe("GET /api/overview", () => {
  beforeEach(() => vi.clearAllMocks());

  it("validates language", async () => {
    expect((await GET(makeReq("/api/overview?language=x"))).status).toBe(400);
  });

  it("counts per box, due cards, error list and lessons", async () => {
    const now = Date.now();
    mockPrisma.vocab.findMany.mockResolvedValue([
      { box: 1, lastAskedAt: null },
      { box: 1, lastAskedAt: new Date() },
      { box: 3, lastAskedAt: new Date() }, // not due
      { box: 5, lastAskedAt: new Date(now - 30 * 24 * 3600 * 1000) }, // due
    ]);
    mockPrisma.attempt.findMany.mockResolvedValue([
      { vocabId: "a", correct: false, createdAt: new Date(now - 1000) },
      { vocabId: "b", correct: true, createdAt: new Date(now - 1000) },
    ]);
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1", name: "Lektion 1", textbook: { name: "Buch" }, _count: { vocabs: 4 } }]);

    const body = await (await GET(makeReq("/api/overview?language=latein"))).json();
    expect(body).toEqual({
      total: 4,
      boxes: [2, 0, 1, 0, 1],
      due: 3,
      errors: 1,
      lessons: [{ id: "l1", name: "Lektion 1", textbookName: "Buch", count: 4 }],
    });
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: { textbook: { language: "latein" } } });
  });
});
