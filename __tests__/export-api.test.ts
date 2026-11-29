import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq, vocabRow } from "./helpers";

const mockPrisma = vi.hoisted(() => ({ textbook: { findMany: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/export/csv/route";

async function text(res: Response) {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(await res.arrayBuffer()));
}

describe("/api/export/csv (ALE-88)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("exports the selected lessons as one CSV with buch and lektion in front", async () => {
    mockPrisma.textbook.findMany.mockResolvedValue([
      {
        name: "Latein",
        lessons: [
          { name: "Wortschatz 1", vocabs: [vocabRow({ term: "servus" })] },
          { name: "Wortschatz 2", vocabs: [vocabRow({ term: "dominus", genitive: null })] },
        ],
      },
      { name: "Englisch", lessons: [{ name: "Unit 1", vocabs: [vocabRow({ term: "dog", wordType: "noun", genitive: null, genus: null })] }] },
    ]);
    const res = await GET(makeReq("/api/export/csv?lesson=l1&lesson=l2&lesson=l3"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/text\/csv/);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="vokabeln.csv"');
    const lines = (await text(res)).split("\r\n");
    expect(lines[0]).toBe("﻿buch;lektion;begriff;bedeutungen;wortart;stammformen;genitiv;genus;unregelmaessig;simple_past;past_participle;beispiel");
    expect(lines.slice(1, 4).map((l) => l.split(";").slice(0, 3).join(";"))).toEqual([
      "Latein;Wortschatz 1;servus",
      "Latein;Wortschatz 2;dominus",
      "Englisch;Unit 1;dog",
    ]);
  });

  it("lets the database sort books and lessons like the admin page and only loads the selected lessons", async () => {
    mockPrisma.textbook.findMany.mockResolvedValue([{ name: "B", lessons: [{ name: "L", vocabs: [] }] }]);
    await GET(makeReq("/api/export/csv?lesson=l1&lesson=%20l2%20&lesson=l1&lesson="));
    const args = mockPrisma.textbook.findMany.mock.calls[0][0];
    const ids = { in: ["l1", "l2"] };
    expect(args.where).toEqual({ lessons: { some: { id: ids } } });
    expect(args.orderBy).toEqual([{ language: "asc" }, { name: "asc" }]);
    expect(args.include.lessons.where).toEqual({ id: ids });
    expect(args.include.lessons.orderBy).toEqual([{ position: "asc" }, { createdAt: "asc" }]);
    expect(args.include.lessons.include.vocabs.orderBy).toEqual([{ position: "asc" }, { createdAt: "asc" }]);
  });

  it("returns only the header for selected lessons without vocabs", async () => {
    mockPrisma.textbook.findMany.mockResolvedValue([{ name: "B", lessons: [{ name: "Leer", vocabs: [] }] }]);
    const res = await GET(makeReq("/api/export/csv?lesson=l1"));
    expect(res.status).toBe(200);
    expect((await text(res)).split("\r\n").filter(Boolean)).toHaveLength(1);
  });

  it("returns 400 without lessons and with too many lessons", async () => {
    expect((await GET(makeReq("/api/export/csv"))).status).toBe(400);
    expect((await GET(makeReq("/api/export/csv?lesson=%20"))).status).toBe(400);
    const many = Array.from({ length: 201 }, (_, i) => `lesson=l${i}`).join("&");
    expect((await GET(makeReq(`/api/export/csv?${many}`))).status).toBe(400);
    expect(mockPrisma.textbook.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 when none of the lessons exists", async () => {
    mockPrisma.textbook.findMany.mockResolvedValue([]);
    expect((await GET(makeReq("/api/export/csv?lesson=gone"))).status).toBe(404);
  });

  it("returns 500 on database errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockPrisma.textbook.findMany.mockRejectedValue(new Error("db down"));
    expect((await GET(makeReq("/api/export/csv?lesson=l1"))).status).toBe(500);
  });
});
