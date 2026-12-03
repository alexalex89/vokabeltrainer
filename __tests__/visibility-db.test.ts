// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import type { Learner } from "@/lib/learner";
import { LANGUAGES } from "@/lib/types";
import { as, jsonReq, makeReq } from "./helpers";

/**
 * ALE-97: Der Prisma-Filter `visibleLessonWhere` (Lernen) und die reine Funktion `isLessonVisible` (Benutzerverwaltung)
 * müssen auf denselben Daten dieselben Lektionen liefern – auch so gespreizt, wie die Lern-API sie benutzt.
 */
const dir = mkdtempSync(path.join(tmpdir(), "vokabeltrainer-visibility-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

type Prisma = typeof import("@/lib/prisma").prisma;
let prisma: Prisma;
let visibleLessonWhere: typeof import("@/lib/learner").visibleLessonWhere;
let isLessonVisible: typeof import("@/lib/visibility").isLessonVisible;

const LESSONS = [
  ["L-all", "latein", true],
  ["L-ka", "latein", false],
  ["L-kb", "latein", false],
  ["L-none", "latein", false],
  ["E-all", "englisch", true],
  ["E-kb", "englisch", false],
  ["E-none", "englisch", false],
  ["F-ka", "franzoesisch", false],
  ["F-none", "franzoesisch", false],
] as const;

const LEARNERS: Learner[] = [
  { userId: "u0", isAdmin: false, classId: null, classLanguages: null },
  { userId: "u1", isAdmin: false, classId: "ka", classLanguages: ["latein", "franzoesisch"] },
  { userId: "u2", isAdmin: false, classId: "kb", classLanguages: ["englisch"] },
  { userId: "u3", isAdmin: false, classId: "kempty", classLanguages: [] },
  { userId: "u1", isAdmin: true, classId: "ka", classLanguages: ["latein", "franzoesisch"] },
  { userId: "u4", isAdmin: false, classId: null, classLanguages: null },
];

beforeAll(async () => {
  ({ prisma } = await import("@/lib/prisma"));
  ({ visibleLessonWhere } = await import("@/lib/learner"));
  ({ isLessonVisible } = await import("@/lib/visibility"));
  const migrationsDir = path.resolve(__dirname, "../prisma/migrations");
  for (const migration of readdirSync(migrationsDir).filter((d) => /^\d{14}_/.test(d)).sort()) {
    const sql = readFileSync(path.join(migrationsDir, migration, "migration.sql"), "utf8");
    for (const stmt of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(stmt);
  }

  for (const lang of LANGUAGES) await prisma.textbook.create({ data: { id: `tb-${lang}`, name: lang, language: lang } });
  for (const [id, lang, all] of LESSONS) await prisma.lesson.create({ data: { id, textbookId: `tb-${lang}`, name: id, releasedToAll: all } });
  await prisma.schoolClass.create({ data: { id: "ka", name: "Klasse A", languages: ["latein", "franzoesisch"] } });
  await prisma.schoolClass.create({ data: { id: "kb", name: "Klasse B", languages: ["englisch"] } });
  await prisma.schoolClass.create({ data: { id: "kempty", name: "Klasse C", languages: [] } });
  await prisma.classLessonRelease.createMany({
    data: [
      { classId: "ka", lessonId: "L-ka" },
      { classId: "ka", lessonId: "F-ka" },
      { classId: "kb", lessonId: "L-kb" },
      { classId: "kb", lessonId: "E-kb" },
      { classId: "kempty", lessonId: "L-ka" },
    ],
  });
  await prisma.vocab.create({ data: { id: "v-all", lessonId: "L-all", term: "servus", meanings: ["Sklave"] } });
  await prisma.vocab.create({ data: { id: "v-fr", lessonId: "F-none", term: "la maison", meanings: ["Haus"] } });
  await prisma.user.createMany({
    data: [
      { id: "u0", remoteUser: "user-0", displayName: "0" },
      { id: "u1", remoteUser: "user-1", displayName: "1", classId: "ka" },
      { id: "u2", remoteUser: "user-2", displayName: "2", classId: "kb" },
      { id: "u3", remoteUser: "user-3", displayName: "3", classId: "kempty" },
      { id: "u4", remoteUser: "user-4", displayName: "4" },
    ],
  });
  await prisma.lessonRelease.createMany({
    data: [
      { userId: "u0", lessonId: "L-none", granted: true },
      { userId: "u0", lessonId: "L-all", granted: false },
      { userId: "u1", lessonId: "E-none", granted: true },
      { userId: "u1", lessonId: "F-ka", granted: false },
      { userId: "u1", lessonId: "L-all", granted: true },
      { userId: "u3", lessonId: "F-none", granted: true },
    ],
  });
});

// ALE-100: jede Latein-Lektion führt eine eigene Fertigkeit ein, damit jede Freigabeart den strengen Fall zeigt
const LESSON_SKILLS = { "L-all": "subst.nom-akk", "L-ka": "subst.dat", "L-kb": "verb.praesens", "L-none": "verb.esse-posse" } as const;

beforeAll(async () => {
  await prisma.lessonSkill.createMany({ data: Object.entries(LESSON_SKILLS).map(([lessonId, skillKey]) => ({ lessonId, skillKey })) });
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

async function expected(learner: Learner, language?: string): Promise<string[]> {
  const lessons = await prisma.lesson.findMany({
    include: { textbook: { select: { language: true } }, classReleases: { select: { classId: true } }, releases: { select: { userId: true, granted: true } } },
  });
  return lessons
    .filter((l) => !language || l.textbook.language === language)
    .filter((l) =>
      isLessonVisible(
        {
          language: l.textbook.language,
          releasedToAll: l.releasedToAll,
          classIds: l.classReleases.map((c) => c.classId),
          override: l.releases.find((r) => r.userId === learner.userId)?.granted ?? null,
        },
        learner,
      ),
    )
    .map((l) => l.id)
    .sort();
}

async function actual(where: object): Promise<string[]> {
  return (await prisma.lesson.findMany({ where, select: { id: true } })).map((l) => l.id).sort();
}

describe("visibleLessonWhere matches isLessonVisible", () => {
  it.each(LEARNERS.map((l) => [`${l.userId}${l.isAdmin ? " (admin)" : ""}`, l] as const))("%s", async (_name, learner) => {
    expect(await actual(visibleLessonWhere(learner))).toEqual(await expected(learner));
    for (const language of LANGUAGES) {
      expect(await actual({ ...visibleLessonWhere(learner), textbook: { language } })).toEqual(await expected(learner, language));
    }
  });

  it("covers the expected cases", async () => {
    expect(await expected(LEARNERS[0])).toEqual(["E-all", "L-none"]);
    expect(await expected(LEARNERS[1])).toEqual(["E-none", "L-all", "L-ka"]);
    expect(await expected(LEARNERS[2])).toEqual(["E-all", "E-kb"]);
    expect(await expected(LEARNERS[3])).toEqual(["F-none"]);
  });
});

describe("learning API with real data", () => {
  it("a forced lock blocks answering even if the lesson is released to all", async () => {
    const { POST } = await import("@/app/api/practice/answer/route");
    const body = { vocabId: "v-all", mode: "leitner", answers: { meaning: "Sklave" } };
    const locked = await POST(jsonReq("/api/practice/answer", "POST", body, as("user-0")));
    expect(locked.status).toBe(404);
    expect((await locked.json()).details).toMatch(/gesperrt/);
    expect((await POST(jsonReq("/api/practice/answer", "POST", body, as("user-1")))).status).toBe(200);
    // Klasse mit anderem Fach: für alle frei reicht nicht
    expect((await POST(jsonReq("/api/practice/answer", "POST", body, as("user-2")))).status).toBe(404);
  });

  it("a forced release in a foreign subject is practised in French and appears in /api/me", async () => {
    const { GET: me } = await import("@/app/api/me/route");
    expect(await (await me(makeReq("/api/me", as("user-3")))).json()).toEqual({ languages: ["franzoesisch"] });
    const { POST } = await import("@/app/api/practice/answer/route");
    const res = await POST(jsonReq("/api/practice/answer", "POST", { vocabId: "v-fr", mode: "test", answers: { term: "La Maison" } }, as("user-3")));
    expect(await res.json()).toMatchObject({ correct: true });
  });
});

describe("ALE-100: freigeschaltete Grammatik je Freigabeart", () => {
  let loadUnlocked: typeof import("@/lib/latin/grammar-api").loadUnlocked;
  let unlockedFrom: typeof import("@/lib/latin/skills").unlockedFrom;
  let userDetail: typeof import("@/lib/users").userDetail;
  beforeAll(async () => {
    ({ loadUnlocked } = await import("@/lib/latin/grammar-api"));
    ({ unlockedFrom } = await import("@/lib/latin/skills"));
    ({ userDetail } = await import("@/lib/users"));
  });

  const skillsOf = (u: { all: boolean; skills: ReadonlySet<string> }) => (u.all ? "alles" : [...u.skills].sort());

  /** Reine Berechnung wie im Benutzerdetail: sichtbare Latein-Lektionen (isLessonVisible) → unlockedFrom. */
  async function pure(learner: Learner) {
    const ids = await expected(learner, "latein");
    const lessons = await prisma.lesson.findMany({ where: { id: { in: ids } }, select: { skills: { select: { skillKey: true } } } });
    return unlockedFrom(lessons.map((l) => ({ skills: l.skills.map((s) => s.skillKey) })));
  }

  it.each(LEARNERS.map((l) => [`${l.userId}${l.isAdmin ? " (admin)" : ""}`, l] as const))("%s: DB filter and pure rule agree", async (_name, learner) => {
    expect(skillsOf(await loadUnlocked(learner))).toEqual(skillsOf(await pure(learner)));
    if (!learner.isAdmin) {
      const detail = await userDetail(learner.userId);
      const fromDetail = detail!.grammar.all ? "alles" : detail!.grammar.skills.map((s) => s.key).sort();
      expect(fromDetail).toEqual(skillsOf(await loadUnlocked(learner)));
    }
  });

  it("covers every kind of release", async () => {
    const [u0, u1, u2, u3, admin, u4] = LEARNERS;
    // für alle frei (ohne Klasse, ohne Überschreibung)
    expect(skillsOf(await loadUnlocked(u4))).toEqual(["subst.nom-akk"]);
    // einzeln erzwungen frei (L-none) und erzwungen gesperrt (L-all, obwohl für alle frei)
    expect(skillsOf(await loadUnlocked(u0))).toEqual(["verb.esse-posse"]);
    // Klasse: für die Klasse frei (L-ka) plus für alle frei (L-all); L-kb (andere Klasse) nicht
    expect(skillsOf(await loadUnlocked(u1))).toEqual(["subst.dat", "subst.nom-akk"]);
    // Klasse ohne Latein: keine sichtbare Latein-Lektion → Übergang
    expect(skillsOf(await loadUnlocked(u2))).toBe("alles");
    expect(skillsOf(await loadUnlocked(u3))).toBe("alles");
    // Admin sieht alle Lektionen
    expect(skillsOf(await loadUnlocked(admin))).toEqual(["subst.dat", "subst.nom-akk", "verb.esse-posse", "verb.praesens"]);
  });

  it("Übergang: a visible Latin lesson without skills frees everything, only for those who see it", async () => {
    const [u0, u1] = LEARNERS;
    await prisma.lesson.create({ data: { id: "L-extra", textbookId: "tb-latein", name: "L-extra" } });
    await prisma.lessonRelease.create({ data: { userId: "u0", lessonId: "L-extra", granted: true } });
    try {
      expect(skillsOf(await loadUnlocked(u0))).toBe("alles");
      expect(skillsOf(await pure(u0))).toBe("alles");
      expect((await userDetail("u0"))!.grammar).toMatchObject({ all: true, unassigned: ["L-extra"] });
      expect(skillsOf(await loadUnlocked(u1))).toEqual(["subst.dat", "subst.nom-akk"]);
    } finally {
      await prisma.lesson.delete({ where: { id: "L-extra" } });
    }
  });

  it("the grammar API uses it: a topic of a locked lesson is locked, puellae before the dative is only Nom. Pl.", async () => {
    await prisma.vocab.create({ data: { id: "v-puella", lessonId: "L-all", term: "puella", meanings: ["Mädchen"], wordType: "noun", genitive: "puellae", genus: "f" } });
    const { GET: tasks } = await import("@/app/api/grammar/tasks/route");
    const { POST: answer } = await import("@/app/api/grammar/answer/route");
    // user-4 sieht nur L-all (Nom./Akk.)
    expect(await (await tasks(makeReq("/api/grammar/tasks?topic=dativ", as("user-4")))).json()).toEqual({ tasks: [], locked: true });
    const res = await answer(jsonReq("/api/grammar/answer", "POST", { vocabId: "v-puella", taskType: "identify", skillKey: "subst.nom-akk", key: "nom.pl", answer: ["nom.pl"] }, as("user-4")));
    expect(await res.json()).toMatchObject({ correct: true, expected: ["nom.pl"] });
    // user-1 sieht L-ka (Dativ) dazu: puellae ist Dat. Sg. und Nom. Pl.
    const both = await answer(jsonReq("/api/grammar/answer", "POST", { vocabId: "v-puella", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg", "nom.pl"] }, as("user-1")));
    expect(await both.json()).toMatchObject({ correct: true });
  });
});
