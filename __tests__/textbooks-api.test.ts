import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { makeReq, jsonReq, params } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  textbook: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  lesson: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as LIST, POST as CREATE } from "@/app/api/textbooks/route";
import { PUT as UPDATE, DELETE as REMOVE } from "@/app/api/textbooks/[id]/route";
import { GET as LIST_LESSONS, POST as CREATE_LESSON } from "@/app/api/textbooks/[id]/lessons/route";
import { GET as GET_LESSON, PUT as UPDATE_LESSON, DELETE as REMOVE_LESSON } from "@/app/api/lessons/[id]/route";

const notFoundError = Object.assign(new Error("not found"), { code: "P2025" });

describe("textbooks API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists textbooks with lessons", async () => {
    mockPrisma.textbook.findMany.mockResolvedValue([{ id: "t1", lessons: [] }]);
    expect(await (await LIST()).json()).toEqual([{ id: "t1", lessons: [] }]);
    // Freigabestand je Lektion für die Verwaltung (ALE-91)
    expect(mockPrisma.textbook.findMany.mock.calls[0][0].include.lessons.include).toEqual({
      _count: { select: { vocabs: true, releases: { where: { granted: true } }, classReleases: true } },
    });
  });

  it("releases a lesson to everyone and locks it again (ALE-91)", async () => {
    mockPrisma.lesson.update.mockResolvedValue({ id: "l1" });
    await UPDATE_LESSON(jsonReq("/api/lessons/l1", "PUT", { releasedToAll: true }), params({ id: "l1" }));
    expect(mockPrisma.lesson.update).toHaveBeenCalledWith({ where: { id: "l1" }, data: { releasedToAll: true } });
    await UPDATE_LESSON(jsonReq("/api/lessons/l1", "PUT", { releasedToAll: false }), params({ id: "l1" }));
    expect(mockPrisma.lesson.update).toHaveBeenLastCalledWith({ where: { id: "l1" }, data: { releasedToAll: false } });
    expect((await UPDATE_LESSON(jsonReq("/api/lessons/l1", "PUT", { releasedToAll: "yes" }), params({ id: "l1" }))).status).toBe(400);
  });

  it("creates a textbook with validated language", async () => {
    mockPrisma.textbook.create.mockResolvedValue({ id: "t1" });
    const res = await CREATE(jsonReq("/api/textbooks", "POST", { name: " Buch ", language: "latein", layoutHint: " 3 Spalten " }));
    expect(res.status).toBe(201);
    expect(mockPrisma.textbook.create).toHaveBeenCalledWith({ data: { name: "Buch", language: "latein", layoutHint: "3 Spalten" } });

    expect((await CREATE(jsonReq("/api/textbooks", "POST", { name: "Buch", language: "french" }))).status).toBe(400);
    expect((await CREATE(jsonReq("/api/textbooks", "POST", { name: " ", language: "latein" }))).status).toBe(400);
  });

  it("rejects invalid JSON", async () => {
    expect((await CREATE(makeReq("/api/textbooks", { method: "POST", body: "{" }))).status).toBe(400);
  });

  it("updates name and layout hint but not the language", async () => {
    mockPrisma.textbook.update.mockResolvedValue({ id: "t1" });
    await UPDATE(jsonReq("/api/textbooks/t1", "PUT", { name: "Neu", layoutHint: "x", language: "englisch" }), params({ id: "t1" }));
    expect(mockPrisma.textbook.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { name: "Neu", layoutHint: "x" } });
  });

  it("returns 404 when updating or deleting unknown textbooks", async () => {
    mockPrisma.textbook.update.mockRejectedValue(notFoundError);
    mockPrisma.textbook.delete.mockRejectedValue(notFoundError);
    expect((await UPDATE(jsonReq("/api/textbooks/x", "PUT", { name: "a" }), params({ id: "x" }))).status).toBe(404);
    expect((await REMOVE(makeReq("/api/textbooks/x", { method: "DELETE" }), params({ id: "x" }))).status).toBe(404);
  });

  it("deletes a textbook", async () => {
    mockPrisma.textbook.delete.mockResolvedValue({});
    expect((await REMOVE(makeReq("/api/textbooks/t1", { method: "DELETE" }), params({ id: "t1" }))).status).toBe(204);
    expect(mockPrisma.textbook.delete).toHaveBeenCalledWith({ where: { id: "t1" } });
  });
});

describe("lessons API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists and creates lessons of a textbook, appended at the end", async () => {
    mockPrisma.textbook.findUnique.mockResolvedValue({ id: "t1" });
    mockPrisma.lesson.findMany.mockResolvedValue([]);
    expect((await LIST_LESSONS(makeReq("/api/textbooks/t1/lessons"), params({ id: "t1" }))).status).toBe(200);

    mockPrisma.lesson.count.mockResolvedValue(2);
    mockPrisma.lesson.create.mockResolvedValue({ id: "l3" });
    const res = await CREATE_LESSON(jsonReq("/api/textbooks/t1/lessons", "POST", { name: "Lektion 3" }), params({ id: "t1" }));
    expect(res.status).toBe(201);
    expect(mockPrisma.lesson.create).toHaveBeenCalledWith({ data: { textbookId: "t1", name: "Lektion 3", position: 2 } });
  });

  it("validates lesson name and textbook", async () => {
    expect((await CREATE_LESSON(jsonReq("/api/textbooks/t1/lessons", "POST", { name: "" }), params({ id: "t1" }))).status).toBe(400);
    mockPrisma.textbook.findUnique.mockResolvedValue(null);
    expect((await CREATE_LESSON(jsonReq("/api/textbooks/x/lessons", "POST", { name: "L" }), params({ id: "x" }))).status).toBe(404);
    expect((await LIST_LESSONS(makeReq("/api/textbooks/x/lessons"), params({ id: "x" }))).status).toBe(404);
  });

  it("gets, updates and deletes a lesson", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1", textbook: { language: "latein" } });
    expect((await GET_LESSON(makeReq("/api/lessons/l1"), params({ id: "l1" }))).status).toBe(200);

    mockPrisma.lesson.update.mockResolvedValue({ id: "l1" });
    await UPDATE_LESSON(jsonReq("/api/lessons/l1", "PUT", { name: "Neu", position: 4 }), params({ id: "l1" }));
    expect(mockPrisma.lesson.update).toHaveBeenCalledWith({ where: { id: "l1" }, data: { name: "Neu", position: 4 } });
    expect((await UPDATE_LESSON(jsonReq("/api/lessons/l1", "PUT", { position: -1 }), params({ id: "l1" }))).status).toBe(400);

    mockPrisma.lesson.delete.mockResolvedValue({});
    expect((await REMOVE_LESSON(makeReq("/api/lessons/l1", { method: "DELETE" }), params({ id: "l1" }))).status).toBe(204);
  });

  it("returns 404 for unknown lessons", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    mockPrisma.lesson.delete.mockRejectedValue(notFoundError);
    expect((await GET_LESSON(makeReq("/api/lessons/x"), params({ id: "x" }))).status).toBe(404);
    expect((await REMOVE_LESSON(makeReq("/api/lessons/x", { method: "DELETE" }), params({ id: "x" }))).status).toBe(404);
  });
});

describe("schema", () => {
  const schema = readFileSync(path.resolve(__dirname, "../prisma/schema.prisma"), "utf8");
  const migration = readFileSync(path.resolve(__dirname, "../prisma/migrations/20261129000000_init/migration.sql"), "utf8");

  it("cascades deletes from textbook to lessons, vocabs and attempts", () => {
    expect(schema).toMatch(/textbook\s+Textbook\s+@relation\([^)]*onDelete: Cascade\)/);
    expect(schema).toMatch(/lesson\s+Lesson\s+@relation\([^)]*onDelete: Cascade\)/);
    expect(schema).toMatch(/vocab\s+Vocab\s+@relation\([^)]*onDelete: Cascade\)/);
    expect((migration.match(/ON DELETE CASCADE/g) ?? []).length).toBe(3);
  });
});
