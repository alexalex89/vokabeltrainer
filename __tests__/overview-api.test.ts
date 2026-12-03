import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { as, makeReq } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn() },
  attempt: { findMany: vi.fn() },
  grammarAttempt: { findMany: vi.fn() },
  lesson: { findMany: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "@/app/api/overview/route";

describe("GET /api/overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // fester Zeitpunkt mitten am Berliner Tag, damit "heute/gestern" nicht an Mitternacht kippt
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T11:00:00Z"));
    mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
    mockPrisma.grammarAttempt.findMany.mockResolvedValue([]);
  });
  afterEach(() => vi.useRealTimers());

  it("validates language", async () => {
    expect((await GET(makeReq("/api/overview?language=x", as("user-a")))).status).toBe(400);
  });

  it("without a Pangolin user: readable 403 and no shared progress", async () => {
    const res = await GET(makeReq("/api/overview?language=latein"));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "Forbidden", details: expect.stringMatching(/PIN, Passwort oder Freigabelink/) });
    expect(mockPrisma.vocab.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.user.upsert).not.toHaveBeenCalled();
  });

  it("counts per box, due cards, error list and lessons", async () => {
    const now = Date.now();
    mockPrisma.vocab.findMany.mockResolvedValue([
      { progress: [] }, // nie geübt: Fach 1, fällig
      { progress: [{ box: 1, lastAskedAt: new Date() }] },
      { progress: [{ box: 3, lastAskedAt: new Date() }] }, // not due
      { progress: [{ box: 5, lastAskedAt: new Date(now - 30 * 24 * 3600 * 1000) }] }, // due
    ]);
    const languageAttempts = [
      { vocabId: "a", correct: false, createdAt: new Date(now - 1000) },
      { vocabId: "b", correct: true, createdAt: new Date(now - 1000) },
    ];
    // sprachübergreifend: heute und gestern geübt
    const allDates = [{ createdAt: new Date(now - 1000) }, { createdAt: new Date(now - 24 * 3600 * 1000) }];
    mockPrisma.attempt.findMany.mockImplementation((args: { where: { vocab?: unknown } }) => Promise.resolve(args.where.vocab ? languageAttempts : allDates));
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1", name: "Lektion 1", textbook: { name: "Buch" }, _count: { vocabs: 4 }, skills: [] }]);

    const body = await (await GET(makeReq("/api/overview?language=latein", as("user-a")))).json();
    expect(body).toEqual({
      total: 4,
      boxes: [2, 0, 1, 0, 1],
      due: 3,
      errors: 1,
      lessons: [{ id: "l1", name: "Lektion 1", textbookName: "Buch", count: 4, grammar: false }],
      streak: { current: 2, longest: 2, practicedToday: true },
    });
    // eigene Daten, nur sichtbare Lektionen (ALE-91)
    const visible = { OR: [{ releases: { some: { userId: "u1", granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId: "u1", granted: false } } }] }], textbook: { language: "latein" } };
    expect(mockPrisma.attempt.findMany).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { createdAt: true } });
    expect(mockPrisma.attempt.findMany.mock.calls[0][0].where).toMatchObject({ userId: "u1", vocab: { lesson: visible } });
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual({ lesson: visible });
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].where).toEqual(visible);
  });

  it.each([
    ["latein", [{ skillKey: "subst.dat" }], true],
    ["latein", [{ skillKey: "unbekannt" }], false],
    ["latein", [], false],
    ["englisch", [{ skillKey: "subst.dat" }], false],
    ["franzoesisch", [], false],
  ])("ALE-102: grammar flag of a %s lesson with skills %j is %s", async (language, skills, grammar) => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    mockPrisma.attempt.findMany.mockResolvedValue([]);
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1", name: "Lektion 1", textbook: { name: "Buch" }, _count: { vocabs: 0 }, skills }]);
    const body = await (await GET(makeReq(`/api/overview?language=${language}`, as("user-a")))).json();
    expect(body.lessons).toEqual([{ id: "l1", name: "Lektion 1", textbookName: "Buch", count: 0, grammar }]);
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].include.skills).toEqual({ select: { skillKey: true } });
  });

  it("ALE-99: the streak also counts form-trainer answers, by Berlin calendar day", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    mockPrisma.lesson.findMany.mockResolvedValue([]);
    // Vokabeln zuletzt am 27.11. (Berlin); Formentrainer am 28.11. um 23:30 Berlin und am 29.11. um 00:30 Berlin
    mockPrisma.attempt.findMany.mockImplementation((args: { where: { vocab?: unknown } }) =>
      Promise.resolve(args.where.vocab ? [] : [{ createdAt: new Date("2026-11-27T10:00:00Z") }]),
    );
    mockPrisma.grammarAttempt.findMany.mockResolvedValue([{ createdAt: new Date("2026-11-28T22:30:00Z") }, { createdAt: new Date("2026-11-28T23:30:00Z") }]);

    const body = await (await GET(makeReq("/api/overview?language=latein", as("user-a")))).json();
    expect(body.streak).toEqual({ current: 3, longest: 3, practicedToday: true });
    expect(mockPrisma.grammarAttempt.findMany).toHaveBeenCalledWith({ where: { userId: "u1" }, select: { createdAt: true } });
  });

  it("ALE-99: form-trainer answers alone keep the streak alive", async () => {
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    mockPrisma.lesson.findMany.mockResolvedValue([]);
    mockPrisma.attempt.findMany.mockResolvedValue([]);
    mockPrisma.grammarAttempt.findMany.mockResolvedValue([{ createdAt: new Date("2026-11-28T10:00:00Z") }]);
    const body = await (await GET(makeReq("/api/overview?language=englisch", as("user-a")))).json();
    expect(body.streak).toEqual({ current: 1, longest: 1, practicedToday: false });
  });
});
