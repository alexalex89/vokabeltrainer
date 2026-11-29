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
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1" });
    expect(await resolveLearner(new Headers({ "Remote-User": "user-a", "Remote-Role": "Vokabeln, Admin" }))).toEqual({ userId: "u1", isAdmin: true });
    const args = mockPrisma.user.upsert.mock.calls[0][0];
    expect(args.where).toEqual({ remoteUser: "user-a" });
    expect(args.create).toEqual({ remoteUser: "user-a", displayName: "user-a", isAdmin: true });
    expect(args.update).toMatchObject({ displayName: "user-a", isAdmin: true });
    expect(args.update.lastSeenAt).toBeInstanceOf(Date);
  });

  it("falls back to the existing row when a parallel first call created it", async () => {
    mockPrisma.user.upsert.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1" });
    expect(await resolveLearner(new Headers({ "Remote-User": "user-a" }))).toEqual({ userId: "u1", isAdmin: false });
  });

  it("rethrows other database errors", async () => {
    mockPrisma.user.upsert.mockRejectedValue(new Error("boom"));
    await expect(resolveLearner(new Headers({ "Remote-User": "user-a" }))).rejects.toThrow("boom");
  });
});

describe("visibleLessonWhere / progressState", () => {
  it("admins see every lesson, learners released ones", () => {
    expect(visibleLessonWhere({ userId: "u1", isAdmin: true })).toEqual({});
    expect(visibleLessonWhere({ userId: "u1", isAdmin: false })).toEqual({ OR: [{ releasedToAll: true }, { releases: { some: { userId: "u1" } } }] });
  });

  it("missing progress means box 1, never asked", () => {
    expect(progressState([])).toEqual({ box: 1, lastAskedAt: null });
    expect(progressState(undefined)).toEqual({ box: 1, lastAskedAt: null });
    const d = new Date();
    expect(progressState([{ box: 3, lastAskedAt: d }])).toEqual({ box: 3, lastAskedAt: d });
  });
});
