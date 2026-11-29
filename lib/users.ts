import { prisma } from "@/lib/prisma";
import { LEGACY_USER_ID, progressState } from "@/lib/learner";
import { isDue } from "@/lib/leitner";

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
  /** Vokabeln in den Lektionen, die der Benutzer beim Lernen sieht. */
  vocabs: number;
  due: number;
  lastPracticedAt: string | null;
  /** Hat eigenen Lernstand (Progress oder Antworten) – dann ist keine Zuordnung des Platzhalters möglich. */
  hasProgress: boolean;
}

export async function listUsers(now = new Date()): Promise<UserSummary[]> {
  const [users, lessons, vocabs, progress, last] = await Promise.all([
    prisma.user.findMany({ orderBy: [{ displayName: "asc" }], include: { releases: { select: { lessonId: true } } } }),
    prisma.lesson.findMany({ select: { id: true, releasedToAll: true } }),
    prisma.vocab.findMany({ select: { id: true, lessonId: true } }),
    prisma.progress.findMany({ select: { userId: true, vocabId: true, box: true, lastAskedAt: true } }),
    prisma.attempt.groupBy({ by: ["userId"], _max: { createdAt: true } }),
  ]);

  const progressByUser = new Map<string, Map<string, { box: number; lastAskedAt: Date | null }>>();
  for (const p of progress) {
    const map = progressByUser.get(p.userId) ?? new Map();
    map.set(p.vocabId, p);
    progressByUser.set(p.userId, map);
  }
  const lastByUser = new Map(last.map((l) => [l.userId, l._max.createdAt]));
  const globallyReleased = new Set(lessons.filter((l) => l.releasedToAll).map((l) => l.id));

  const summaries = users.map((u) => {
    const legacy = u.remoteUser === null;
    // Wie beim Lernen: Admins (Rolle beim letzten Aufruf) und der Platzhalter sehen alle Lektionen
    const allLessons = legacy || u.isAdmin;
    const own = new Set(u.releases.map((r) => r.lessonId));
    const seen = vocabs.filter((v) => allLessons || globallyReleased.has(v.lessonId) || own.has(v.lessonId));
    const mine = progressByUser.get(u.id);
    const lastPracticed = lastByUser.get(u.id) ?? null;
    return {
      id: u.id,
      remoteUser: u.remoteUser,
      displayName: u.displayName,
      legacy,
      isAdmin: u.isAdmin,
      vocabs: seen.length,
      due: seen.filter((v) => isDue(progressState(mine?.get(v.id)), now)).length,
      lastPracticedAt: lastPracticed ? lastPracticed.toISOString() : null,
      hasProgress: (mine?.size ?? 0) > 0 || lastPracticed !== null,
    };
  });
  // Platzhalter zuerst, damit die Zuordnung auffällt
  return summaries.sort((a, b) => Number(b.legacy) - Number(a.legacy));
}

/** Löscht den Lernstand eines Benutzers (Fächer, Zähler, Antworten). Freigaben bleiben. Der Platzhalter verschwindet ganz. */
export async function resetUser(id: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id }, select: { remoteUser: true } });
  if (!user) return false;
  if (user.remoteUser === null) {
    await prisma.user.delete({ where: { id } }); // Cascade: Progress, Antworten
    return true;
  }
  await prisma.$transaction([prisma.progress.deleteMany({ where: { userId: id } }), prisma.attempt.deleteMany({ where: { userId: id } })]);
  return true;
}

/** Löscht den Lernstand aller Benutzer und den Platzhalter. Benutzer und Freigaben bleiben. */
export async function resetAll(): Promise<void> {
  await prisma.$transaction([
    prisma.progress.deleteMany({}),
    prisma.attempt.deleteMany({}),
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
    const [progress, attempts] = await Promise.all([tx.progress.count({ where: { userId: targetId } }), tx.attempt.count({ where: { userId: targetId } })]);
    if (progress > 0 || attempts > 0) return "has-progress";
    await tx.progress.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    await tx.attempt.updateMany({ where: { userId: LEGACY_USER_ID }, data: { userId: targetId } });
    await tx.user.delete({ where: { id: LEGACY_USER_ID } });
    return "ok";
  });
}

/** Ein Benutzer mit allen Lektionen und ihrem Freigabestand für ihn. */
export async function userDetail(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, include: { releases: { select: { lessonId: true } } } });
  if (!user) return null;
  const own = new Set(user.releases.map((r) => r.lessonId));
  const textbooks = await prisma.textbook.findMany({
    orderBy: [{ language: "asc" }, { name: "asc" }],
    include: { lessons: { orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, releasedToAll: true } } },
  });
  return {
    id: user.id,
    remoteUser: user.remoteUser,
    displayName: user.displayName,
    legacy: user.remoteUser === null,
    isAdmin: user.isAdmin,
    textbooks: textbooks.map((t) => ({
      id: t.id,
      name: t.name,
      language: t.language,
      lessons: t.lessons.map((l) => ({ ...l, releasedToUser: own.has(l.id) })),
    })),
  };
}
