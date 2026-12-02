import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq, jsonReq, params, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  lesson: { findUnique: vi.fn() },
  vocab: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn(), createMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET, POST } from "@/app/api/lessons/[id]/vocabs/route";
import { PUT, DELETE } from "@/app/api/vocabs/[id]/route";

const notFoundError = Object.assign(new Error("not found"), { code: "P2025" });

describe("/api/lessons/[id]/vocabs", () => {
  beforeEach(() => vi.clearAllMocks());

  it("GET returns 404 for unknown lesson", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await GET(makeReq("/api/lessons/x/vocabs"), params({ id: "x" }))).status).toBe(404);
  });

  it("GET lists vocabs of the lesson", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow()]);
    const res = await GET(makeReq("/api/lessons/l1/vocabs"), params({ id: "l1" }));
    expect(await res.json()).toHaveLength(1);
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lessonId: "l1" });
  });

  it("POST bulk validates every item and saves nothing if one is invalid", async () => {
    const res = await POST(
      jsonReq("/api/lessons/l1/vocabs", "POST", { items: [{ term: "et", meanings: ["und"] }, { term: "", meanings: ["x"] }] }),
      params({ id: "l1" }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).details).toMatch(/Eintrag 2/);
    expect(mockPrisma.vocab.createMany).not.toHaveBeenCalled();
  });

  it("POST bulk appends normalised drafts after existing vocabs", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "latein" } });
    mockPrisma.vocab.count.mockResolvedValue(3);
    mockPrisma.vocab.createMany.mockResolvedValue({ count: 2 });
    const res = await POST(
      jsonReq("/api/lessons/l1/vocabs", "POST", {
        items: [
          { term: " et ", meanings: "und, auch" },
          { term: "servus", meanings: ["Sklave"], wordType: "noun", genitive: "servī", genus: "m" },
        ],
      }),
      params({ id: "l1" }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ created: 2 });
    const data = mockPrisma.vocab.createMany.mock.calls[0][0].data;
    expect(data[0]).toMatchObject({ term: "et", meanings: ["und", "auch"], lessonId: "l1", position: 3 });
    expect(data[1]).toMatchObject({ term: "servus", genus: "m", position: 4 });
  });

  it("POST accepts a single vocab", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "latein" } });
    mockPrisma.vocab.count.mockResolvedValue(0);
    mockPrisma.vocab.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(jsonReq("/api/lessons/l1/vocabs", "POST", { term: "et", meanings: ["und"] }), params({ id: "l1" }));
    expect(res.status).toBe(201);
  });

  it("POST rejects the neuter for French lessons (ALE-97)", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "franzoesisch" } });
    const res = await POST(
      jsonReq("/api/lessons/l1/vocabs", "POST", { items: [{ term: "la maison", meanings: ["Haus"], wordType: "noun", genus: "f" }, { term: "le livre", meanings: ["Buch"], wordType: "noun", genus: "n" }] }),
      params({ id: "l1" }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).details).toMatch(/Eintrag 2: Im Französischen gibt es kein Neutrum/);
    expect(mockPrisma.vocab.createMany).not.toHaveBeenCalled();
  });

  it("POST rejects empty items and unknown lessons", async () => {
    expect((await POST(jsonReq("/api/lessons/l1/vocabs", "POST", { items: [] }), params({ id: "l1" }))).status).toBe(400);
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect(
      (await POST(jsonReq("/api/lessons/x/vocabs", "POST", { term: "et", meanings: ["und"] }), params({ id: "x" }))).status,
    ).toBe(404);
  });
});

describe("/api/vocabs/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("PUT validates and updates fields", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue({ lesson: { textbook: { language: "latein" } } });
    mockPrisma.vocab.update.mockResolvedValue(vocabRow());
    const res = await PUT(jsonReq("/api/vocabs/v1", "PUT", { term: "servus", meanings: ["Sklave"], box: 3 }), params({ id: "v1" }));
    expect(res.status).toBe(200);
    expect(mockPrisma.vocab.update.mock.calls[0][0]).toMatchObject({ where: { id: "v1" }, data: { term: "servus" } });
    // ALE-91: das Fach gehört zum Lernstand jedes Benutzers, nicht zur Vokabel
    expect(mockPrisma.vocab.update.mock.calls[0][0].data).not.toHaveProperty("box");
  });

  it("PUT rejects invalid data", async () => {
    expect((await PUT(jsonReq("/api/vocabs/v1", "PUT", { term: "" }), params({ id: "v1" }))).status).toBe(400);
  });

  it("PUT rejects the neuter in French lessons, but not in Latin ones (ALE-97)", async () => {
    const body = { term: "le livre", meanings: ["Buch"], wordType: "noun", genus: "n" };
    mockPrisma.vocab.findUnique.mockResolvedValue({ lesson: { textbook: { language: "franzoesisch" } } });
    expect((await PUT(jsonReq("/api/vocabs/v1", "PUT", body), params({ id: "v1" }))).status).toBe(400);
    expect(mockPrisma.vocab.update).not.toHaveBeenCalled();
    mockPrisma.vocab.findUnique.mockResolvedValue({ lesson: { textbook: { language: "latein" } } });
    mockPrisma.vocab.update.mockResolvedValue(vocabRow());
    expect((await PUT(jsonReq("/api/vocabs/v1", "PUT", body), params({ id: "v1" }))).status).toBe(200);
  });

  it("PUT and DELETE return 404 for unknown vocab", async () => {
    mockPrisma.vocab.findUnique.mockResolvedValue(null);
    mockPrisma.vocab.update.mockRejectedValue(notFoundError);
    mockPrisma.vocab.delete.mockRejectedValue(notFoundError);
    expect((await PUT(jsonReq("/api/vocabs/x", "PUT", { term: "a", meanings: ["b"] }), params({ id: "x" }))).status).toBe(404);
    expect((await DELETE(makeReq("/api/vocabs/x", { method: "DELETE" }), params({ id: "x" }))).status).toBe(404);
  });

  it("DELETE removes the vocab", async () => {
    mockPrisma.vocab.delete.mockResolvedValue({});
    expect((await DELETE(makeReq("/api/vocabs/v1", { method: "DELETE" }), params({ id: "v1" }))).status).toBe(204);
  });
});
