import { prisma } from "@/lib/prisma";
import { LEGACY_USER_ID, progressState } from "@/lib/learner";
import { isDue } from "@/lib/leitner";
import { defaultVisible, isLessonVisible, parseLanguages, type VisibilityContext } from "@/lib/visibility";
import { SKILL_KEYS, isSkillKey, skillLabel, unlockedFrom } from "@/lib/latin/skills";

/**
 * Benutzerverwaltung (ALE-91, nur Admin). Die App kennt nur Benutzer, die den Trainer schon aufgerufen haben,
 * dazu den Platzhalter "Bisheriger Lernstand" (remoteUser = null) aus der Migration.
 */
export interface UserSummary {
  id: string;
  remoteUser: string | null;
  displayName: string;
  legacy: boolean;
  isAdmin: boolean;
  /** Klasse (ALE-97), null = keine. */
  className: string | null;
  /** Vokabeln in den Lektionen, die der Benutzer beim Lernen sieht. */
  vocabs: number;
  due: number;
  lastPracticedAt: string | null;
  /** Hat eigenen Lernstand (Progress oder Antworten) – dann ist keine Zuordnung des Platzhalters möglich. */
  hasProgress: boolean;
}

export async function listUsers(now = new Date()): Promise<UserSummary[]> {
  const [users, lessons, vocabs, progress, last, lastGrammar] = await Promise.all([
    prisma.user.findMany({
      orderBy: [{ displayName: "asc" }],
      include: { releases: { select: { lessonId: true, granted: true } }, schoolClass: { select: { name: true, languages: true } } },
    }),
    prisma.lesson.findMany({ select: { id: true, releasedToAll: true, textbook: { select: { language: true } }, classReleases: { select: { classId: true } } } }),
    prisma.vocab.findMany({ select: { id: true, lessonId: true } }),
    prisma.progress.findMany({ select: { userId: true, vocabId: true, box: true, lastAskedAt: true } }),
    prisma.attempt.groupBy({ by: ["userId"], _max: { createdAt: true } }),
    prisma.grammarAttempt.groupBy({ by: ["userId"], _max: { createdAt: true } }),
  ]);

  const progressByUser = new Map<string, Map<string, { box: number; lastAskedAt: Date | null }>>();
  for (const p of progress) {
    const map = progressByUser.get(p.userId) ?? new Map();
    map.set(p.vocabId, p);
    progressByUser.set(p.userId, map);
  }
  // Zuletzt geübt: Vokabeln oder Formentrainer (ALE-99)
  const lastByUser = new Map<string, Date | null>(last.map((l) => [l.userId, l._max.createdAt]));
  for (const g of lastGrammar) {
    const prev = lastByUser.get(g.userId);
    const at = g._max.createdAt;
    if (at && (!prev || at > prev)) lastByUser.set(g.userId, at);
  }

  const summaries = users.map((u) => {
    const legacy = u.remoteUser === null;
    // Wie beim Lernen: Admins (Rolle beim letzten Aufruf) und der Platzhalter sehen alle Lektionen
    const ctx = visibilityContext(u, legacy || u.isAdmin);
    const overrides = new Map(u.releases.map((r) => [r.lessonId, r.granted]));
    const visibleLessons = new Set(
      lessons.filter((l) => isLessonVisible({ ...lessonFacts(l), override: overrides.get(l.id) ?? null }, ctx)).map((l) => l.id),
    );
    const seen = vocabs.filter((v) => visibleLessons.has(v.lessonId));
    const mine = progressByUser.get(u.id);
    const lastPracticed = lastByUser.get(u.id) ?? null;
    return {
      id: u.id,
      remoteUser: u.remoteUser,
      displayName: u.displayName,
      legacy,
      isAdmin: u.isAdmin,
      className: u.schoolClass?.name ?? null,
      vocabs: seen.length,
      due: seen.filter((v) => isDue(progressState(mine?.get(v.id)), now)).length,
      lastPracticedAt: lastPracticed ? lastPracticed.toISOString() : null,
      hasProgress: (mine?.size ?? 0) > 0 || lastPracticed !== null,
    };
  });
  // Platzhalter zuerst, damit die Zuordnung auffällt
  return summaries.sort((a, b) => Number(b.legacy) - Number(a.legacy));
}

function visibilityContext(u: { classId: string | null; schoolClass: { languages: unknown } | null }, isAdmin: boolean): VisibilityContext {
  return u.schoolClass ? { isAdmin, classId: u.classId, classLanguages: parseLanguages(u.schoolClass.languages) } : { isAdmin, classId: null, classLanguages: null };
}

function lessonFacts(l: { releasedToAll: boolean; textbook: { language: string }; classReleases: { classId: string }[] }) {
  return { language: l.textbook.language, releasedToAll: l.releasedToAll, classIds: l.classReleases.map((c) => c.classId) };
}

/** Löscht den Lernstand eines Benutzers (Fächer, Zähler, Antworten inkl. Formentrainer und Lernstand pro Fertigkeit, ALE-101). Freigaben bleiben. Der Platzhalter verschwindet ganz. */
export async function resetUser(id: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id }, select: { remoteUser: true } });
  if (!user) return false;
  if (user.remoteUser === null) {
    await prisma.user.delete({ where: { id } }); // Cascade: Progress, Antworten
    return true;
  }
  await prisma.$transaction([
    prisma.progress.deleteMany({ where: { userId: id } }),
    prisma.attempt.deleteMany({ where: { userId: id } }),
    prisma.grammarAttempt.deleteMany({ where: { userId: id } }),
    prisma.grammarProgress.deleteMany({ where: { userId: id } }),
  ]);
  return true;
}

/** Löscht den Lernstand aller Benutzer und den Platzhalter. Benutzer und Freigaben bleiben. */
export async function resetAll(): Promise<void> {
  await prisma.$transaction([
    prisma.progress.deleteMany({}),
    prisma.attempt.deleteMany({}),
    prisma.grammarAttempt.deleteMany({}),
    prisma.grammarProgress.deleteMany({}),
    prisma.user.deleteMany({ where: { remoteUser: null } }),
  ]);
}

export type AssignResult = "ok" | "no-legacy" | "no-user" | "is-legacy" | "has-progress";

/** Ordnet den Platzhalter "Bisheriger Lernstand" einem Benutzer ohne eigenen Lernstand zu und entfernt ihn. */
export async function assignLegacy(targetId: string): Promise<AssignResult> {
  return prisma.$transaction(async (tx) => {
    const [legacy, target] = await Promise.all([
      tx.user.findUnique({ where: { id: LEGACY_USER_ID }, select: { id: true } }),
      tx.user.findUnique({ where: { id: targetId }, select: { remoteUser: true } }),
    ]);
    if (!legacy) return "no-legacy";
    if (!target) return "no-user";
    if (target.remoteUser === null) return "is-legacy";
    const [progress, attempts, grammar, grammarProgress] = await Promise.all([
      tx.progress.count({ where: { userId: targetId } }),
      tx.attempt.count({ where: { userId: targetId } }),
      tx.grammarAttempt.count({ where: { userId: targetId } }),
      tx.grammarProgress.count({ where: { userId: targetId } }),
    ]);
    if (progress > 0 || attempts > 0 || grammar > 0 || grammarProgress > 0) return "has-progress";
    await tx.progress.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    await tx.attempt.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    // Formentrainer (ALE-99/ALE-101) mitnehmen, sonst löscht das Entfernen des Platzhalters sie per Cascade
    await tx.grammarAttempt.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    await tx.grammarProgress.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    await tx.user.delete({ where: { id: LEGACY_USER_ID } });
    return "ok";
  });
}

/** Überschreibung der Freigabe pro Benutzer (ALE-97): erzwungen frei, erzwungen gesperrt oder wie Klasse (null). */
export type ReleaseOverride = "granted" | "denied" | null;

/** Ein Benutzer mit Klasse, allen Klassen zur Auswahl und allen Lektionen mit ihrem Freigabestand für ihn. */
export async function userDetail(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    include: { releases: { select: { lessonId: true, granted: true } }, schoolClass: { select: { languages: true } } },
  });
  if (!user) return null;
  const overrides = new Map(user.releases.map((r) => [r.lessonId, r.granted]));
  const ctx = visibilityContext(user, false);
  const [textbooks, classes] = await Promise.all([
    prisma.textbook.findMany({
      orderBy: [{ language: "asc" }, { name: "asc" }],
      include: {
        lessons: {
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, releasedToAll: true, classReleases: { select: { classId: true } }, skills: { select: { skillKey: true } } },
        },
      },
    }),
    prisma.schoolClass.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  // ALE-100: freigeschaltete Grammatik wie beim Lernen (Admins und der Platzhalter sehen alle Lektionen, wie listUsers)
  const legacy = user.remoteUser === null;
  const learnCtx = visibilityContext(user, legacy || user.isAdmin);
  const visibleLatin = textbooks
    .filter((t) => t.language === "latein")
    .flatMap((t) => t.lessons.filter((l) => isLessonVisible({ ...lessonFacts({ ...l, textbook: t }), override: overrides.get(l.id) ?? null }, learnCtx)));
  const unlocked = unlockedFrom(visibleLatin.map((l) => ({ skills: l.skills.map((s) => s.skillKey) })));
  return {
    id: user.id,
    remoteUser: user.remoteUser,
    displayName: user.displayName,
    legacy,
    isAdmin: user.isAdmin,
    classId: ctx.classId,
    classes,
    grammar: {
      /** Übergang: alles frei, weil eine sichtbare Latein-Lektion (oder keine) ohne Fertigkeit ist. */
      all: unlocked.all,
      /** Sichtbare Latein-Lektionen ohne Fertigkeit (Grund für `all`). */
      unassigned: visibleLatin.filter((l) => !l.skills.some((s) => isSkillKey(s.skillKey))).map((l) => l.name),
      skills: SKILL_KEYS.filter((k) => unlocked.skills.has(k)).map((key) => ({ key, label: skillLabel(key) })),
    },
    textbooks: textbooks.map((t) => ({
      id: t.id,
      name: t.name,
      language: t.language,
      lessons: t.lessons.map((l) => {
        const granted = overrides.get(l.id);
        const facts = lessonFacts({ ...l, textbook: t });
        return {
          id: l.id,
          name: l.name,
          releasedToAll: l.releasedToAll,
          /** Frei ohne Überschreibung ("wie Klasse"). */
          defaultVisible: defaultVisible(facts, ctx),
          override: (granted === undefined ? null : granted ? "granted" : "denied") as ReleaseOverride,
        };
      }),
    })),
  };
}

export type SetClassResult = "ok" | "no-user" | "is-legacy" | "no-class";

/** Ordnet einen Benutzer einer Klasse zu (null = keine Klasse). Der Platzhalter bekommt keine Klasse. */
export async function setUserClass(id: string, classId: string | null): Promise<SetClassResult> {
  const [user, schoolClass] = await Promise.all([
    prisma.user.findUnique({ where: { id }, select: { remoteUser: true } }),
    classId === null ? Promise.resolve(null) : prisma.schoolClass.findUnique({ where: { id: classId }, select: { id: true } }),
  ]);
  if (!user) return "no-user";
  if (user.remoteUser === null) return "is-legacy";
  if (classId !== null && !schoolClass) return "no-class";
  await prisma.user.update({ where: { id }, data: { classId } });
  return "ok";
}
