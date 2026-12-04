import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { as, makeReq } from "./helpers";

const mockPrisma = vi.hoisted(() => ({
  vocab: { findMany: vi.fn() },
  attempt: { findMany: vi.fn() },
  grammarAttempt: { findMany: vi.fn() },
  grammarProgress: { findMany: vi.fn() },
  lesson: { findMany: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as route } from "@/app/api/stats/route";

const GET = (req: ReturnType<typeof makeReq>) => route(makeReq(req.nextUrl.pathname + req.nextUrl.search, as("user-a")));

const at = (day: string, time = "11:00") => new Date(`${day}T${time}:00Z`);

const lessons = [
  { id: "l1", name: "Lektion 1", textbook: { name: "Buch" }, _count: { vocabs: 2 } },
  { id: "l2", name: "Lektion 2", textbook: { name: "Buch" }, _count: { vocabs: 1 } },
];
const vocabs = [
  // Lernstand des Benutzers (ALE-91); "b" ohne Zeile = Fach 1
  { id: "a", lessonId: "l1", createdAt: at("2026-11-01"), progress: [{ box: 2, lastAskedAt: at("2026-11-29") }] },
  { id: "b", lessonId: "l1", createdAt: at("2026-11-01"), progress: [] },
  { id: "c", lessonId: "l2", createdAt: at("2026-11-01"), progress: [{ box: 1, lastAskedAt: at("2026-11-28") }] },
];
const languageAttempts = [
  { vocabId: "a", mode: "leitner", correct: true, box: 2, createdAt: at("2026-11-29") },
  { vocabId: "b", mode: "leitner", correct: false, box: 1, createdAt: at("2026-11-29", "11:05") },
  { vocabId: "c", mode: "test", correct: true, box: 1, createdAt: at("2026-11-28") },
  { vocabId: "c", mode: "test", correct: true, box: 1, createdAt: at("2026-10-01") }, // außerhalb des Zeitraums
];
// sprachübergreifend (auch Englisch am 27.11.)
const allDates = [...languageAttempts.map((a) => ({ createdAt: a.createdAt })), { createdAt: at("2026-11-27") }];

function setup() {
  mockPrisma.grammarAttempt.findMany.mockResolvedValue([]);
  mockPrisma.grammarProgress.findMany.mockResolvedValue([]);
  mockPrisma.lesson.findMany.mockResolvedValue(lessons);
  mockPrisma.vocab.findMany.mockResolvedValue(vocabs);
  mockPrisma.user.upsert.mockResolvedValue({ id: "u1", classId: null, schoolClass: null });
  mockPrisma.attempt.findMany.mockImplementation((args: { where: { vocab?: unknown } }) =>
    Promise.resolve(args.where.vocab ? languageAttempts : allDates),
  );
}

describe("GET /api/stats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-11-29", "12:00"));
    setup();
  });
  afterEach(() => vi.useRealTimers());

  it("validates language and days", async () => {
    expect((await GET(makeReq("/api/stats?language=x"))).status).toBe(400);
    for (const days of ["6", "366", "abc", "7.5"]) {
      expect((await GET(makeReq(`/api/stats?language=latein&days=${days}`))).status).toBe(400);
    }
  });

  it("returns 404 for a lesson that is not in this language", async () => {
    expect((await GET(makeReq("/api/stats?language=latein&lessonId=other"))).status).toBe(404);
  });

  it("ALE-99: the streak counts form-trainer answers (Berlin day), totals do not", async () => {
    // 26.11. 00:30 Berlin = 25.11. 23:30 UTC; schließt an die Vokabel-Tage 27.–29.11. an
    mockPrisma.grammarAttempt.findMany.mockResolvedValue([{ createdAt: new Date("2026-11-25T23:30:00Z") }]);
    const body = await (await GET(makeReq("/api/stats?language=latein&days=7"))).json();
    expect(body.streak).toEqual({ current: 4, longest: 4, practicedToday: true });
    expect(body.totals).toEqual({ attempts: 4, correct: 3 });
  });

  it("aggregates streak, totals, days and lessons for a language", async () => {
    const res = await GET(makeReq("/api/stats?language=latein&days=7"));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.streak).toEqual({ current: 3, longest: 3, practicedToday: true });
    expect(body.totals).toEqual({ attempts: 4, correct: 3 });
    expect(body.recent).toEqual({ attempts: 3, correct: 2 });
    expect(body.days).toHaveLength(7);
    expect(body.days[0].day).toBe("2026-11-23");
    expect(body.days.at(-2)).toEqual({ day: "2026-11-28", attempts: 1, correct: 1, vocabs: 1, boxes: [3, 0, 0, 0, 0] });
    expect(body.days.at(-1)).toEqual({ day: "2026-11-29", attempts: 2, correct: 1, vocabs: 2, boxes: [2, 1, 0, 0, 0] });
    expect(body.lessons).toEqual([
      { id: "l1", name: "Lektion 1", textbookName: "Buch", count: 2, boxes: [1, 1, 0, 0, 0], attempts: 2, correct: 1 },
      { id: "l2", name: "Lektion 2", textbookName: "Buch", count: 1, boxes: [1, 0, 0, 0, 0], attempts: 2, correct: 2 },
    ]);

    // nur sichtbare Lektionen und eigene Daten (ALE-91)
    const visible = { lesson: { OR: [{ releases: { some: { userId: "u1", granted: true } } }, { AND: [{ releasedToAll: true }, { releases: { none: { userId: "u1", granted: false } } }] }], textbook: { language: "latein" } } };
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].where).toEqual(visible.lesson);
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].where).toEqual(visible);
    expect(mockPrisma.vocab.findMany.mock.calls[0][0].select.progress.where).toEqual({ userId: "u1" });
    const attemptCalls = mockPrisma.attempt.findMany.mock.calls.map((c) => c[0]);
    expect(attemptCalls).toContainEqual(expect.objectContaining({ where: { userId: "u1", vocab: visible } }));
    expect(attemptCalls).toContainEqual({ where: { userId: "u1" }, select: { createdAt: true } });
  });

  it("ALE-104: skill overview for Latin from the user's own progress, catalog order, with due day; empty for other languages", async () => {
    mockPrisma.grammarProgress.findMany.mockResolvedValue([
      { userId: "u1", skillKey: "subst.dat", mode: "bilden", box: 1, correctCount: 0, wrongCount: 2, lastAskedAt: at("2026-11-29"), lastWrongAt: at("2026-11-29") },
      { userId: "u1", skillKey: "subst.dat", mode: "erkennen", box: 3, correctCount: 5, wrongCount: 1, lastAskedAt: at("2026-11-28"), lastWrongAt: null },
      { userId: "u1", skillKey: "subst.nom", mode: "erkennen", box: 2, correctCount: 1, wrongCount: 0, lastAskedAt: at("2026-11-27"), lastWrongAt: null },
      { userId: "u1", skillKey: "subst.alt", mode: "erkennen", box: 2, correctCount: 1, wrongCount: 0, lastAskedAt: null, lastWrongAt: null },
    ]);
    const body = await (await GET(makeReq("/api/stats?language=latein&lessonId=l2"))).json();
    expect(mockPrisma.grammarProgress.findMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(body.skills).toEqual([
      { skillKey: "subst.nom", label: "Nominativ (Sg. und Pl.)", mode: "erkennen", box: 2, correct: 1, wrong: 0, due: true, dueDay: "2026-11-29" },
      { skillKey: "subst.dat", label: "Dativ (Sg. und Pl.)", mode: "erkennen", box: 3, correct: 5, wrong: 1, due: false, dueDay: "2026-12-01" },
      { skillKey: "subst.dat", label: "Dativ (Sg. und Pl.)", mode: "bilden", box: 1, correct: 0, wrong: 2, due: true, dueDay: "2026-11-29" },
    ]);
    mockPrisma.grammarProgress.findMany.mockClear();
    const en = await (await GET(makeReq("/api/stats?language=englisch"))).json();
    expect(en.skills).toEqual([]);
    expect(mockPrisma.grammarProgress.findMany).not.toHaveBeenCalled();
  });

  it("without a Pangolin user: readable 403", async () => {
    const res = await route(makeReq("/api/stats?language=latein"));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Forbidden");
    expect(mockPrisma.attempt.findMany).not.toHaveBeenCalled();
  });

  it("filters days and totals by lesson but always lists all lessons; streak stays global", async () => {
    const body = await (await GET(makeReq("/api/stats?language=latein&lessonId=l2"))).json();
    expect(body.days).toHaveLength(30);
    expect(body.totals).toEqual({ attempts: 2, correct: 2 });
    expect(body.recent).toEqual({ attempts: 1, correct: 1 });
    expect(body.days.at(-1)).toMatchObject({ attempts: 0, vocabs: 0, boxes: [1, 0, 0, 0, 0] });
    expect(body.lessons.map((l: { id: string }) => l.id)).toEqual(["l1", "l2"]);
    expect(body.streak.current).toBe(3);
  });
});
