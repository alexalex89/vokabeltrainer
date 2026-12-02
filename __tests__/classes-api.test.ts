import { describe, it, expect, vi, beforeEach } from "vitest";
import { as, jsonReq, makeReq, params } from "./helpers";

/** ALE-97: Klassen-API (nur Admin, proxy.ts) und Fächer des Lernenden (/api/me). Echte DB: visibility-db.test.ts. */
const mockPrisma = vi.hoisted(() => ({
  schoolClass: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  lesson: { findUnique: vi.fn() },
  classLessonRelease: { upsert: vi.fn(), deleteMany: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
  textbook: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as LIST, POST as CREATE } from "@/app/api/classes/route";
import { PUT as UPDATE, DELETE as REMOVE } from "@/app/api/classes/[id]/route";
import { PUT as RELEASE, DELETE as REVOKE } from "@/app/api/lessons/[id]/class-releases/[classId]/route";
import { GET as ME } from "@/app/api/me/route";

const unique = Object.assign(new Error("unique"), { code: "P2002" });
const missing = Object.assign(new Error("missing"), { code: "P2025" });

beforeEach(() => vi.clearAllMocks());

describe("GET/POST /api/classes", () => {
  it("lists classes with subjects, user count and released lessons", async () => {
    mockPrisma.schoolClass.findMany.mockResolvedValue([
      { id: "ka", name: "Klasse A", languages: ["franzoesisch", "latein", "x"], _count: { users: 2 }, releases: [{ lessonId: "l1" }] },
    ]);
    expect(await (await LIST()).json()).toEqual([{ id: "ka", name: "Klasse A", languages: ["latein", "franzoesisch"], userCount: 2, lessonIds: ["l1"] }]);
  });

  it("creates a class with trimmed name and validated subjects", async () => {
    mockPrisma.schoolClass.create.mockResolvedValue({ id: "ka", name: "Klasse A" });
    const res = await CREATE(jsonReq("/api/classes", "POST", { name: "  Klasse A ", languages: ["franzoesisch", "englisch"] }));
    expect(res.status).toBe(201);
    expect(mockPrisma.schoolClass.create).toHaveBeenCalledWith({ data: { name: "Klasse A", languages: ["englisch", "franzoesisch"] } });
    expect(await res.json()).toEqual({ id: "ka", name: "Klasse A", languages: ["englisch", "franzoesisch"], userCount: 0, lessonIds: [] });

    await CREATE(jsonReq("/api/classes", "POST", { name: "B" }));
    expect(mockPrisma.schoolClass.create).toHaveBeenLastCalledWith({ data: { name: "B", languages: [] } });
  });

  it("rejects missing names, unknown subjects and duplicates", async () => {
    expect((await CREATE(jsonReq("/api/classes", "POST", { name: " " }))).status).toBe(400);
    expect((await CREATE(jsonReq("/api/classes", "POST", { name: "A", languages: ["spanisch"] }))).status).toBe(400);
    expect((await CREATE(jsonReq("/api/classes", "POST", { name: "A", languages: "latein" }))).status).toBe(400);
    mockPrisma.schoolClass.create.mockRejectedValue(unique);
    const res = await CREATE(jsonReq("/api/classes", "POST", { name: "A" }));
    expect(res.status).toBe(400);
    expect((await res.json()).details).toMatch(/gibt es schon/);
  });
});

describe("PUT/DELETE /api/classes/[id]", () => {
  it("renames and changes subjects", async () => {
    expect((await UPDATE(jsonReq("/x", "PUT", { name: "Klasse B", languages: ["latein"] }), params({ id: "ka" }))).status).toBe(204);
    expect(mockPrisma.schoolClass.update).toHaveBeenCalledWith({ where: { id: "ka" }, data: { name: "Klasse B", languages: ["latein"] } });
    expect((await UPDATE(jsonReq("/x", "PUT", { languages: [] }), params({ id: "ka" }))).status).toBe(204);
    expect(mockPrisma.schoolClass.update).toHaveBeenLastCalledWith({ where: { id: "ka" }, data: { languages: [] } });
  });

  it("validates and maps unknown class and duplicate name", async () => {
    expect((await UPDATE(jsonReq("/x", "PUT", { name: "" }), params({ id: "ka" }))).status).toBe(400);
    expect((await UPDATE(jsonReq("/x", "PUT", { languages: ["x"] }), params({ id: "ka" }))).status).toBe(400);
    mockPrisma.schoolClass.update.mockRejectedValueOnce(missing);
    expect((await UPDATE(jsonReq("/x", "PUT", { name: "A" }), params({ id: "x" }))).status).toBe(404);
    mockPrisma.schoolClass.update.mockRejectedValueOnce(unique);
    expect((await UPDATE(jsonReq("/x", "PUT", { name: "A" }), params({ id: "ka" }))).status).toBe(400);
  });

  it("deletes a class (users keep their progress and become classless via onDelete: SetNull)", async () => {
    expect((await REMOVE(makeReq("/x"), params({ id: "ka" }))).status).toBe(204);
    expect(mockPrisma.schoolClass.delete).toHaveBeenCalledWith({ where: { id: "ka" } });
    mockPrisma.schoolClass.delete.mockRejectedValueOnce(missing);
    expect((await REMOVE(makeReq("/x"), params({ id: "x" }))).status).toBe(404);
  });
});

describe("/api/lessons/[id]/class-releases/[classId]", () => {
  it("releases a lesson for a class and revokes it", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.schoolClass.findUnique.mockResolvedValue({ id: "ka" });
    expect((await RELEASE(makeReq("/x"), params({ id: "l1", classId: "ka" }))).status).toBe(204);
    expect(mockPrisma.classLessonRelease.upsert).toHaveBeenCalledWith({
      where: { classId_lessonId: { classId: "ka", lessonId: "l1" } },
      create: { classId: "ka", lessonId: "l1" },
      update: {},
    });
    expect((await REVOKE(makeReq("/x"), params({ id: "l1", classId: "ka" }))).status).toBe(204);
    expect(mockPrisma.classLessonRelease.deleteMany).toHaveBeenCalledWith({ where: { classId: "ka", lessonId: "l1" } });
  });

  it("404 for unknown lesson or class", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    mockPrisma.schoolClass.findUnique.mockResolvedValue({ id: "ka" });
    expect((await RELEASE(makeReq("/x"), params({ id: "x", classId: "ka" }))).status).toBe(404);
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.schoolClass.findUnique.mockResolvedValue(null);
    expect((await RELEASE(makeReq("/x"), params({ id: "l1", classId: "x" }))).status).toBe(404);
    expect(mockPrisma.classLessonRelease.upsert).not.toHaveBeenCalled();
  });
});

describe("GET /api/me", () => {
  it("needs a Pangolin user", async () => {
    expect((await ME(makeReq("/api/me"))).status).toBe(403);
  });

  it("learners without class and admins get all subjects", async () => {
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
    expect(await (await ME(makeReq("/api/me", as("user-a")))).json()).toEqual({ languages: ["latein", "englisch", "franzoesisch"] });
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: "ka", schoolClass: { languages: [] } });
    expect(await (await ME(makeReq("/api/me", as("user-a", "Admin")))).json()).toEqual({ languages: ["latein", "englisch", "franzoesisch"] });
    expect(mockPrisma.textbook.findMany).not.toHaveBeenCalled();
  });

  it("class subjects plus subjects of forced releases", async () => {
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: "ka", schoolClass: { languages: ["franzoesisch"] } });
    mockPrisma.textbook.findMany.mockResolvedValue([{ language: "latein" }]);
    expect(await (await ME(makeReq("/api/me", as("user-a")))).json()).toEqual({ languages: ["latein", "franzoesisch"] });
    expect(mockPrisma.textbook.findMany.mock.calls[0][0].where).toEqual({ lessons: { some: { releases: { some: { userId: "u1", granted: true } } } } });
  });
});
