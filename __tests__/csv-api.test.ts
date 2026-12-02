import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq, params, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  lesson: { findUnique: vi.fn() },
  vocab: { findMany: vi.fn(), create: vi.fn(), createMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET, POST } from "@/app/api/lessons/[id]/csv/route";

describe("/api/lessons/[id]/csv", () => {
  beforeEach(() => vi.clearAllMocks());

  it("GET exports CSV with BOM, header and a safe file name", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", name: "Lektion 3: Rom" });
    mockPrisma.vocab.findMany.mockResolvedValue([vocabRow()]);
    const res = await GET(makeReq("/api/lessons/l1/csv"), params({ id: "l1" }));
    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

    expect(res.headers.get("Content-Type")).toMatch(/text\/csv/);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="Lektion_3_Rom.csv"');
    expect(text.startsWith("﻿begriff;bedeutungen;")).toBe(true);
    expect(text).toContain("servus;Sklave, Diener;substantiv;;servī;m;");
  });

  it("GET returns 404 for unknown lesson", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await GET(makeReq("/api/lessons/x/csv"), params({ id: "x" }))).status).toBe(404);
  });

  it("POST returns drafts and row errors without saving", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "latein" } });
    const csv = "begriff;bedeutungen\net;und\n;fehlt\n";
    const res = await POST(makeReq("/api/lessons/l1/csv", { method: "POST", body: csv }), params({ id: "l1" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.drafts).toEqual([expect.objectContaining({ term: "et", meanings: ["und"] })]);
    expect(body.errors).toEqual([expect.objectContaining({ line: 3 })]);
    expect(mockPrisma.vocab.create).not.toHaveBeenCalled();
    expect(mockPrisma.vocab.createMany).not.toHaveBeenCalled();
  });

  it("POST imports French rows with accents and apostrophes, and flags the neuter (ALE-97)", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "franzoesisch" } });
    const csv = "begriff;bedeutungen;wortart;stammformen;genitiv;genus\nl’école;die Schule;substantiv;;;f\nle livre;das Buch;substantiv;;;n\n";
    const body = await (await POST(makeReq("/api/lessons/l1/csv", { method: "POST", body: csv }), params({ id: "l1" }))).json();
    expect(body.drafts).toEqual([expect.objectContaining({ term: "l’école", meanings: ["die Schule"], genus: "f" })]);
    expect(body.errors).toEqual([{ line: 3, message: expect.stringMatching(/kein Neutrum/) }]);
  });

  it("POST rejects oversized bodies (bytes, by Content-Length or content)", async () => {
    const big = makeReq("/api/lessons/l1/csv", { method: "POST", body: "x", headers: { "Content-Length": "5000000" } });
    expect((await POST(big, params({ id: "l1" }))).status).toBe(413);
    const multiByte = "ä".repeat(600_000); // 600k chars, 1.2 MB
    expect((await POST(makeReq("/api/lessons/l1/csv", { method: "POST", body: multiByte }), params({ id: "l1" }))).status).toBe(413);
  });

  it("POST rejects empty bodies and unknown lessons", async () => {
    expect((await POST(makeReq("/api/lessons/l1/csv", { method: "POST", body: "  " }), params({ id: "l1" }))).status).toBe(400);
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await POST(makeReq("/api/lessons/x/csv", { method: "POST", body: "begriff\nx" }), params({ id: "x" }))).status).toBe(404);
  });
});
