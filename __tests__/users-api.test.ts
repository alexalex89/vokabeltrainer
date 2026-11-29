import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReq, params } from "./helpers";

/** Admin-API der Benutzerverwaltung (ALE-91). Das Zusammenspiel mit echter DB prüft db-integration.test.ts. */
const mockPrisma = vi.hoisted(() => ({
  user: { findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
  lesson: { findMany: vi.fn(), findUnique: vi.fn() },
  textbook: { findMany: vi.fn() },
  vocab: { findMany: vi.fn() },
  progress: { findMany: vi.fn(), deleteMany: vi.fn() },
  attempt: { groupBy: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
  lessonRelease: { upsert: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as LIST } from "@/app/api/users/route";
import { GET as DETAIL } from "@/app/api/users/[id]/route";
import { GET as STATS } from "@/app/api/users/[id]/stats/route";
import { DELETE as RESET } from "@/app/api/users/[id]/progress/route";
import { POST as ASSIGN } from "@/app/api/users/[id]/legacy/route";
import { PUT as RELEASE, DELETE as REVOKE } from "@/app/api/lessons/[id]/releases/[userId]/route";

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.$transaction.mockImplementation((arg: unknown) => (typeof arg === "function" ? arg(mockPrisma) : Promise.resolve(arg)));
});

describe("GET /api/users", () => {
  it("summarises vocabs, due cards and last practice per user, placeholder first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T11:00:00Z"));
    mockPrisma.user.findMany.mockResolvedValue([
      { id: "u1", remoteUser: "user-a", displayName: "A", isAdmin: false, releases: [{ lessonId: "l2" }] },
      { id: "u2", remoteUser: "user-b", displayName: "B", isAdmin: false, releases: [] },
      { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand", isAdmin: false, releases: [] },
    ]);
    mockPrisma.lesson.findMany.mockResolvedValue([
      { id: "l1", releasedToAll: true },
      { id: "l2", releasedToAll: false },
      { id: "l3", releasedToAll: false },
    ]);
    mockPrisma.vocab.findMany.mockResolvedValue([
      { id: "a", lessonId: "l1" },
      { id: "b", lessonId: "l2" },
      { id: "c", lessonId: "l3" },
    ]);
    mockPrisma.progress.findMany.mockResolvedValue([{ userId: "u1", vocabId: "a", box: 3, lastAskedAt: new Date() }]);
    mockPrisma.attempt.groupBy.mockResolvedValue([{ userId: "u1", _max: { createdAt: new Date("2026-11-28T23:30:00Z") } }]);

    const body = await (await LIST()).json();
    expect(body.map((u: { id: string }) => u.id)).toEqual(["legacy", "u1", "u2"]);
    expect(body[1]).toEqual({
      id: "u1",
      remoteUser: "user-a",
      displayName: "A",
      legacy: false,
      isAdmin: false,
      vocabs: 2, // l1 für alle, l2 einzeln
      due: 1, // a ist in Fach 3 gerade geübt
      lastPracticedAt: "2026-11-28T23:30:00.000Z",
      hasProgress: true,
    });
    expect(body[2]).toMatchObject({ vocabs: 1, due: 1, lastPracticedAt: null, hasProgress: false });
    expect(body[0]).toMatchObject({ legacy: true, vocabs: 3 });
    vi.useRealTimers();
  });
});

describe("GET /api/users/[id]", () => {
  it("lists all lessons with their release state for the user", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1", remoteUser: "user-a", displayName: "A", isAdmin: false, releases: [{ lessonId: "l2" }] });
    mockPrisma.textbook.findMany.mockResolvedValue([
      { id: "t", name: "Buch", language: "latein", lessons: [{ id: "l1", name: "L1", releasedToAll: true }, { id: "l2", name: "L2", releasedToAll: false }] },
    ]);
    const body = await (await DETAIL(makeReq("/x"), params({ id: "u1" }))).json();
    expect(body).toMatchObject({ id: "u1", legacy: false });
    expect(body.textbooks[0].lessons).toEqual([
      { id: "l1", name: "L1", releasedToAll: true, releasedToUser: false },
      { id: "l2", name: "L2", releasedToAll: false, releasedToUser: true },
    ]);
  });

  it("404 for unknown users", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    expect((await DETAIL(makeReq("/x"), params({ id: "x" }))).status).toBe(404);
    expect((await RESET(makeReq("/x"), params({ id: "x" }))).status).toBe(404);
    expect((await STATS(makeReq("/x?language=latein"), params({ id: "x" }))).status).toBe(404);
  });
});

describe("GET /api/users/[id]/stats", () => {
  it("validates the query and counts all lessons with only this user's data", async () => {
    expect((await STATS(makeReq("/x?language=x"), params({ id: "u1" }))).status).toBe(400);
    expect((await STATS(makeReq("/x?language=latein&days=3"), params({ id: "u1" }))).status).toBe(400);

    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1" });
    mockPrisma.lesson.findMany.mockResolvedValue([]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    mockPrisma.attempt.findMany.mockResolvedValue([]);
    expect((await STATS(makeReq("/x?language=latein"), params({ id: "u1" }))).status).toBe(200);
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].where).toEqual({ textbook: { language: "latein" } });
    for (const [args] of mockPrisma.attempt.findMany.mock.calls) expect(args.where.userId).toBe("u1");
  });
});

describe("DELETE /api/users/[id]/progress", () => {
  it("deletes progress and attempts of one user, keeps releases", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    mockPrisma.progress.deleteMany.mockReturnValue("p");
    mockPrisma.attempt.deleteMany.mockReturnValue("a");
    expect((await RESET(makeReq("/x"), params({ id: "u1" }))).status).toBe(204);
    expect(mockPrisma.progress.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(mockPrisma.attempt.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(mockPrisma.lessonRelease.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.user.delete).not.toHaveBeenCalled();
  });

  it("removes the placeholder entirely", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: null });
    expect((await RESET(makeReq("/x"), params({ id: "legacy" }))).status).toBe(204);
    expect(mockPrisma.user.delete).toHaveBeenCalledWith({ where: { id: "legacy" } });
  });
});

describe("POST /api/users/[id]/legacy", () => {
  it("refuses to assign the placeholder to itself", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "legacy", remoteUser: null });
    expect((await ASSIGN(makeReq("/x"), params({ id: "legacy" }))).status).toBe(400);
  });

  it("explains when there is nothing to assign", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    const res = await ASSIGN(makeReq("/x"), params({ id: "u1" }));
    expect(res.status).toBe(404);
    expect((await res.json()).details).toMatch(/keinen bisherigen Lernstand/);
  });
});

describe("/api/lessons/[id]/releases/[userId]", () => {
  it("releases a lesson to a user and revokes it", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    expect((await RELEASE(makeReq("/x"), params({ id: "l1", userId: "u1" }))).status).toBe(204);
    expect(mockPrisma.lessonRelease.upsert).toHaveBeenCalledWith({
      where: { lessonId_userId: { lessonId: "l1", userId: "u1" } },
      create: { lessonId: "l1", userId: "u1" },
      update: {},
    });
    expect((await REVOKE(makeReq("/x"), params({ id: "l1", userId: "u1" }))).status).toBe(204);
    expect(mockPrisma.lessonRelease.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1", userId: "u1" } });
    expect(mockPrisma.progress.deleteMany).not.toHaveBeenCalled();
  });

  it("404 for unknown lesson or user, 400 for the placeholder", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    expect((await RELEASE(makeReq("/x"), params({ id: "x", userId: "u1" }))).status).toBe(404);
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: null });
    expect((await RELEASE(makeReq("/x"), params({ id: "l1", userId: "legacy" }))).status).toBe(400);
  });
});
