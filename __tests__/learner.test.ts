import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

const mockPrisma = vi.hoisted(() => ({ user: { upsert: vi.fn(), findUnique: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { progressState, resolveLearner, visibleLessonWhere } from "@/lib/learner";

describe("resolveLearner (ALE-91)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("without Remote-User: 403 Forbidden with a readable message and no database access", async () => {
    const res = await resolveLearner(new Headers({ "Remote-Role": "Vokabeln" }));
    expect(res).toBeInstanceOf(NextResponse);
    const r = res as NextResponse;
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ error: "Forbidden", details: expect.stringMatching(/keinen eigenen Lernstand/) });
    expect(mockPrisma.user.upsert).not.toHaveBeenCalled();
  });

  it("creates or updates the user with name and admin role", async () => {
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
    expect(await resolveLearner(new Headers({ "Remote-User": "user-a", "Remote-Role": "Vokabeln, Admin" }))).toEqual({
      userId: "u1",
      isAdmin: true,
      classId: null,
      classLanguages: null,
    });
    const args = mockPrisma.user.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ remoteUser: "user-a" });
    expect(args.create).toEqual({ remoteUser: "user-a", displayName: "user-a", isAdmin: true });
    expect(args.update).toMatchObject({ displayName: "user-a", isAdmin: true });
    expect(args.update.lastSeenAt).toBeInstanceOf(Date);
  });

  it("falls back to the existing row when a parallel first call created it", async () => {
    mockPrisma.user.upsert.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1", classId: "ka", schoolClass: { languages: ["franzoesisch", "x"] } });
    expect(await resolveLearner(new Headers({ "Remote-User": "user-a" }))).toEqual({
      userId: "u1",
      isAdmin: false,
      classId: "ka",
      classLanguages: ["franzoesisch"],
    });
  });

  it("loads the class and its subjects (ALE-97), unknown subjects are dropped", async () => {
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: "ka", schoolClass: { languages: ["latein", "englisch"] } });
    expect(await resolveLearner(new Headers({ "Remote-User": "user-a" }))).toEqual({ userId: "u1", isAdmin: false, classId: "ka", classLanguages: ["latein", "englisch"] });
    expect(mockPrisma.user.upsert.mock.calls[0][0].select).toMatchObject({ classId: true, schoolClass: { select: { languages: true } } });
  });

  it("rethrows other database errors", async () => {
    mockPrisma.user.upsert.mockRejectedValue(new Error("boom"));
    await expect(resolveLearner(new Headers({ "Remote-User": "user-a" }))).rejects.toThrow("boom");
  });
});

describe("visibleLessonWhere / progressState", () => {
  it("admins see every lesson, learners released ones", () => {
    const noClass = { userId: "u1", classId: null, classLanguages: null };
    expect(visibleLessonWhere({ ...noClass, isAdmin: true })).toEqual({});
    expect(visibleLessonWhere({ ...noClass, isAdmin: false })).toEqual({
      OR: [{ releases: { some: { userId: "u1", granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId: "u1", granted: false } } }] }],
    });
    // Kein textbook auf oberster Ebene: Aufrufer spreizen und ergänzen textbook: { language }
    expect(visibleLessonWhere({ userId: "u1", isAdmin: false, classId: "ka", classLanguages: ["latein"] })).not.toHaveProperty("textbook");
  });

  it("missing progress means box 1, never asked", () => {
    expect(progressState([])).toEqual({ box: 1, lastAskedAt: null });
    expect(progressState(undefined)).toEqual({ box: 1, lastAskedAt: null });
    const d = new Date();
    expect(progressState([{ box: 3, lastAskedAt: d }])).toEqual({ box: 3, lastAskedAt: d });
  });
});
