import { describe, it, expect, vi, beforeEach } from "vitest";
import { jsonReq, makeReq, params } from "./helpers";

/** Admin-API der Benutzerverwaltung (ALE-91). Das Zusammenspiel mit echter DB prüft db-integration.test.ts. */
const mockPrisma = vi.hoisted(() => ({
  user: { findMany: vi.fn(), findUnique: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(), update: vi.fn() },
  schoolClass: { findMany: vi.fn(), findUnique: vi.fn() },
  lesson: { findMany: vi.fn(), findUnique: vi.fn() },
  textbook: { findMany: vi.fn() },
  vocab: { findMany: vi.fn() },
  progress: { findMany: vi.fn(), deleteMany: vi.fn() },
  attempt: { groupBy: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
  grammarAttempt: { groupBy: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn() },
  grammarProgress: { deleteMany: vi.fn(), findMany: vi.fn() },
  lessonRelease: { upsert: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as LIST } from "@/app/api/users/route";
import { GET as DETAIL, PUT as SET_CLASS } from "@/app/api/users/[id]/route";
import { GET as STATS } from "@/app/api/users/[id]/stats/route";
import { DELETE as RESET } from "@/app/api/users/[id]/progress/route";
import { POST as ASSIGN } from "@/app/api/users/[id]/legacy/route";
import { PUT as RELEASE, DELETE as REVOKE } from "@/app/api/lessons/[id]/releases/[userId]/route";

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.$transaction.mockImplementation((arg: unknown) => (typeof arg === "function" ? arg(mockPrisma) : Promise.resolve(arg)));
  mockPrisma.grammarAttempt.groupBy.mockResolvedValue([]);
  mockPrisma.grammarAttempt.findMany.mockResolvedValue([]);
});

describe("GET /api/users", () => {
  it("summarises vocabs, due cards and last practice per user, placeholder first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T11:00:00Z"));
    const none = { classId: null, schoolClass: null };
    mockPrisma.user.findMany.mockResolvedValue([
      { id: "u1", remoteUser: "user-a", displayName: "A", isAdmin: false, releases: [{ lessonId: "l2", granted: true }], ...none },
      { id: "u2", remoteUser: "user-b", displayName: "B", isAdmin: false, releases: [], ...none },
      { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand", isAdmin: false, releases: [], ...none },
    ]);
    const lesson = (id: string, releasedToAll: boolean) => ({ id, releasedToAll, textbook: { language: "latein" }, classReleases: [] });
    mockPrisma.lesson.findMany.mockResolvedValue([lesson("l1", true), lesson("l2", false), lesson("l3", false)]);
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
      className: null,
      vocabs: 2, // l1 für alle, l2 einzeln
      due: 1, // a ist in Fach 3 gerade geübt
      lastPracticedAt: "2026-11-28T23:30:00.000Z",
      hasProgress: true,
    });
    expect(body[2]).toMatchObject({ vocabs: 1, due: 1, lastPracticedAt: null, hasProgress: false });
    expect(body[0]).toMatchObject({ legacy: true, vocabs: 3 });
    vi.useRealTimers();
  });

  it("ALE-99: last practice and hasProgress include form-trainer answers", async () => {
    const none = { classId: null, schoolClass: null };
    mockPrisma.user.findMany.mockResolvedValue([
      { id: "u1", remoteUser: "user-a", displayName: "A", isAdmin: false, releases: [], ...none },
      { id: "u2", remoteUser: "user-b", displayName: "B", isAdmin: false, releases: [], ...none },
    ]);
    mockPrisma.lesson.findMany.mockResolvedValue([]);
    mockPrisma.vocab.findMany.mockResolvedValue([]);
    mockPrisma.progress.findMany.mockResolvedValue([]);
    mockPrisma.attempt.groupBy.mockResolvedValue([{ userId: "u1", _max: { createdAt: new Date("2026-11-27T10:00:00Z") } }]);
    mockPrisma.grammarAttempt.groupBy.mockResolvedValue([
      { userId: "u1", _max: { createdAt: new Date("2026-11-28T10:00:00Z") } },
      { userId: "u2", _max: { createdAt: new Date("2026-11-26T10:00:00Z") } },
    ]);
    const body = await (await LIST()).json();
    expect(body[0]).toMatchObject({ id: "u1", lastPracticedAt: "2026-11-28T10:00:00.000Z", hasProgress: true });
    expect(body[1]).toMatchObject({ id: "u2", lastPracticedAt: "2026-11-26T10:00:00.000Z", hasProgress: true });
  });

  it("counts the lessons of the class and its subjects, with overrides (ALE-97)", async () => {
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: "u1",
        remoteUser: "user-a",
        displayName: "A",
        isAdmin: false,
        classId: "ka",
        schoolClass: { name: "Klasse A", languages: ["franzoesisch"] },
        releases: [{ lessonId: "f2", granted: false }],
      },
    ]);
    const lesson = (id: string, language: string, releasedToAll: boolean, classIds: string[] = []) => ({
      id,
      releasedToAll,
      textbook: { language },
      classReleases: classIds.map((classId) => ({ classId })),
    });
    mockPrisma.lesson.findMany.mockResolvedValue([lesson("l1", "latein", true), lesson("f1", "franzoesisch", false, ["ka"]), lesson("f2", "franzoesisch", true)]);
    mockPrisma.vocab.findMany.mockResolvedValue([
      { id: "a", lessonId: "l1" },
      { id: "b", lessonId: "f1" },
      { id: "c", lessonId: "f2" },
    ]);
    mockPrisma.progress.findMany.mockResolvedValue([]);
    mockPrisma.attempt.groupBy.mockResolvedValue([]);
    const [u] = await (await LIST()).json();
    // l1: Fach nicht in der Klasse, f1: Klassenfreigabe, f2: für alle frei, aber für ihn gesperrt
    expect(u).toMatchObject({ className: "Klasse A", vocabs: 1 });
  });
});

describe("GET /api/users/[id]", () => {
  it("lists class, classes and all lessons with default release and override for the user", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: "u1",
      remoteUser: "user-a",
      displayName: "A",
      isAdmin: false,
      classId: "ka",
      schoolClass: { languages: ["latein"] },
      releases: [
        { lessonId: "l2", granted: true },
        { lessonId: "l3", granted: false },
      ],
    });
    mockPrisma.schoolClass.findMany.mockResolvedValue([{ id: "ka", name: "Klasse A" }]);
    const l = (id: string, releasedToAll: boolean, classIds: string[] = [], skills: string[] = []) => ({
      id,
      name: id,
      releasedToAll,
      classReleases: classIds.map((classId) => ({ classId })),
      skills: skills.map((skillKey) => ({ skillKey })),
    });
    mockPrisma.textbook.findMany.mockResolvedValue([{ id: "t", name: "Buch", language: "latein", lessons: [l("l1", true), l("l2", false), l("l3", false, ["ka"])] }]);
    const body = await (await DETAIL(makeReq("/x"), params({ id: "u1" }))).json();
    expect(body).toMatchObject({ id: "u1", legacy: false, classId: "ka", classes: [{ id: "ka", name: "Klasse A" }] });
    expect(body.textbooks[0].lessons).toEqual([
      { id: "l1", name: "l1", releasedToAll: true, defaultVisible: true, override: null },
      { id: "l2", name: "l2", releasedToAll: false, defaultVisible: false, override: "granted" },
      { id: "l3", name: "l3", releasedToAll: false, defaultVisible: true, override: "denied" },
    ]);
    // ALE-100: sichtbar sind l1 und l2 (l3 erzwungen gesperrt), beide ohne Grammatik → Übergang
    expect(body.grammar).toMatchObject({ all: true, unassigned: ["l1", "l2"] });

    // eine Lektion nur mit unbekanntem (z. B. entferntem) Schlüssel zählt als ohne Grammatik – wie in unlockedFrom
    mockPrisma.textbook.findMany.mockResolvedValue([{ id: "t", name: "Buch", language: "latein", lessons: [l("l1", true, [], ["subst.gen"]), l("l2", false, [], ["subst.dat"])] }]);
    expect((await (await DETAIL(makeReq("/x"), params({ id: "u1" }))).json()).grammar).toMatchObject({ all: true, unassigned: ["l1"] });

    // Grammatik nur aus sichtbaren Latein-Lektionen: l3 (gesperrt, Dativ) zählt nicht, Englisch nicht
    mockPrisma.textbook.findMany.mockResolvedValue([
      { id: "t", name: "Buch", language: "latein", lessons: [l("l1", true, [], ["subst.nom-akk"]), l("l2", false, [], ["verb.3p"]), l("l3", false, ["ka"], ["subst.dat"])] },
      { id: "e", name: "Book", language: "englisch", lessons: [l("e1", true)] },
    ]);
    const strict = await (await DETAIL(makeReq("/x"), params({ id: "u1" }))).json();
    expect(strict.grammar).toEqual({
      all: false,
      unassigned: [],
      skills: [
        { key: "subst.nom-akk", label: "Nominativ und Akkusativ" },
        { key: "verb.3p", label: "Präsens: 3. Person (Sg. und Pl.)" },
      ],
    });
  });

  it("ALE-100: as on the learning side, admins see the grammar of all lessons", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u2", remoteUser: "user-b", displayName: "B", isAdmin: true, classId: null, schoolClass: null, releases: [] });
    mockPrisma.schoolClass.findMany.mockResolvedValue([]);
    mockPrisma.textbook.findMany.mockResolvedValue([
      {
        id: "t",
        name: "Buch",
        language: "latein",
        lessons: [
          { id: "l1", name: "l1", releasedToAll: false, classReleases: [], skills: [{ skillKey: "subst.dat" }] },
          { id: "l2", name: "l2", releasedToAll: false, classReleases: [], skills: [{ skillKey: "subst.nom" }] },
        ],
      },
    ]);
    const body = await (await DETAIL(makeReq("/x"), params({ id: "u2" }))).json();
    expect(body.grammar.skills.map((s: { key: string }) => s.key)).toEqual(["subst.nom", "subst.dat"]);
  });
});

describe("PUT /api/users/[id] (class, ALE-97)", () => {
  it("assigns a class and removes it again", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    mockPrisma.schoolClass.findUnique.mockResolvedValue({ id: "ka" });
    expect((await SET_CLASS(jsonReq("/x", "PUT", { classId: "ka" }), params({ id: "u1" }))).status).toBe(204);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { classId: "ka" } });
    expect((await SET_CLASS(jsonReq("/x", "PUT", { classId: null }), params({ id: "u1" }))).status).toBe(204);
    expect(mockPrisma.user.update).toHaveBeenLastCalledWith({ where: { id: "u1" }, data: { classId: null } });
  });

  it("validates the body, unknown user or class and the placeholder", async () => {
    expect((await SET_CLASS(jsonReq("/x", "PUT", {}), params({ id: "u1" }))).status).toBe(400);
    expect((await SET_CLASS(jsonReq("/x", "PUT", { classId: 3 }), params({ id: "u1" }))).status).toBe(400);
    mockPrisma.user.findUnique.mockResolvedValue(null);
    expect((await SET_CLASS(jsonReq("/x", "PUT", { classId: null }), params({ id: "x" }))).status).toBe(404);
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    mockPrisma.schoolClass.findUnique.mockResolvedValue(null);
    const res = await SET_CLASS(jsonReq("/x", "PUT", { classId: "gone" }), params({ id: "u1" }));
    expect(res.status).toBe(404);
    expect((await res.json()).details).toMatch(/Klasse/);
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: null });
    expect((await SET_CLASS(jsonReq("/x", "PUT", { classId: null }), params({ id: "legacy" }))).status).toBe(400);
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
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
    mockPrisma.grammarAttempt.findMany.mockResolvedValue([]);
    // ALE-104: Fertigkeiten-Übersicht aus dem Lernstand genau dieses Benutzers
    mockPrisma.grammarProgress.findMany.mockResolvedValue([{ userId: "u1", skillKey: "verb.3p", mode: "erkennen", box: 2, correctCount: 3, wrongCount: 1, lastAskedAt: null, lastWrongAt: null }]);
    const res = await STATS(makeReq("/x?language=latein"), params({ id: "u1" }));
    expect(res.status).toBe(200);
    expect((await res.json()).skills).toMatchObject([{ skillKey: "verb.3p", mode: "erkennen", box: 2, correct: 3, wrong: 1, due: true }]);
    expect(mockPrisma.grammarProgress.findMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(mockPrisma.lesson.findMany.mock.calls[0][0].where).toEqual({ textbook: { language: "latein" } });
    for (const [args] of mockPrisma.attempt.findMany.mock.calls) expect(args.where.userId).toBe("u1");
  });
});

describe("DELETE /api/users/[id]/progress", () => {
  it("deletes progress and attempts of one user, keeps releases", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    mockPrisma.progress.deleteMany.mockReturnValue("p");
    mockPrisma.attempt.deleteMany.mockReturnValue("a");
    mockPrisma.grammarAttempt.deleteMany.mockReturnValue("g");
    mockPrisma.grammarProgress.deleteMany.mockReturnValue("gp");
    expect((await RESET(makeReq("/x"), params({ id: "u1" }))).status).toBe(204);
    expect(mockPrisma.progress.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(mockPrisma.attempt.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    // ALE-99: Formentrainer-Antworten gehören zum Lernstand
    expect(mockPrisma.grammarAttempt.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    // ALE-101: Lernstand pro Fertigkeit ebenso
    expect(mockPrisma.grammarProgress.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1" } });
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(["p", "a", "g", "gp"]);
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
  it("forces a lesson free or locked for a user and resets to the class default", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue({ id: "l1" });
    mockPrisma.user.findUnique.mockResolvedValue({ remoteUser: "user-a" });
    const where = { lessonId_userId: { lessonId: "l1", userId: "u1" } };
    expect((await RELEASE(jsonReq("/x", "PUT", { granted: false }), params({ id: "l1", userId: "u1" }))).status).toBe(204);
    expect(mockPrisma.lessonRelease.upsert).toHaveBeenCalledWith({ where, create: { lessonId: "l1", userId: "u1", granted: false }, update: { granted: false } });
    // Ohne Body (bisheriger Aufruf): frei – auch eine bestehende Sperre wird zur Freigabe
    expect((await RELEASE(makeReq("/x", { method: "PUT" }), params({ id: "l1", userId: "u1" }))).status).toBe(204);
    expect(mockPrisma.lessonRelease.upsert).toHaveBeenLastCalledWith({ where, create: { lessonId: "l1", userId: "u1", granted: true }, update: { granted: true } });
    expect((await RELEASE(jsonReq("/x", "PUT", { granted: "no" }), params({ id: "l1", userId: "u1" }))).status).toBe(400);
    expect((await RELEASE(makeReq("/x", { method: "PUT", body: "{" }), params({ id: "l1", userId: "u1" }))).status).toBe(400);
    expect((await RELEASE(makeReq("/x", { method: "PUT", body: "5" }), params({ id: "l1", userId: "u1" }))).status).toBe(400);
    expect((await RELEASE(makeReq("/x", { method: "PUT", body: "[]" }), params({ id: "l1", userId: "u1" }))).status).toBe(400);
    expect(mockPrisma.lessonRelease.upsert).toHaveBeenCalledTimes(2);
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
