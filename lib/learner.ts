import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canManage, remoteDisplayName, remoteUser } from "@/lib/auth";
import type { Prisma } from "@/prisma/generated/prisma/client/client";

/**
 * Lernende Person einer Anfrage (ALE-91). Jeder Pangolin-Benutzer hat einen eigenen Lernstand und wird beim
 * ersten Aufruf angelegt. Ohne `Remote-User` gibt es keinen gemeinsamen Lernstand, sondern eine Meldung
 * und keinen Schreibzugriff.
 */
export interface Learner {
  userId: string;
  /** Rolle "Admin": sieht beim Lernen alle Lektionen, auch nicht freigeschaltete. */
  isAdmin: boolean;
}

/** Id des Platzhalters "Bisheriger Lernstand" aus der Migration ALE-91 (remoteUser = null). */
export const LEGACY_USER_ID = "legacy";

export const NO_USER_MESSAGE =
  "Zum Lernen brauchst du ein eigenes Konto. Mit PIN, Passwort oder Freigabelink gibt es keinen eigenen Lernstand – bitte melde dich mit deinem Benutzer an.";

export const LESSON_NOT_RELEASED_MESSAGE = "Diese Vokabel ist nicht mehr verfügbar: Die Lektion wurde gesperrt oder gelöscht. Beende die Übung und wähle eine andere Lektion.";

export const LESSON_NOT_VISIBLE_MESSAGE = "Diese Lektion gibt es nicht oder sie ist für dich nicht freigeschaltet. Wähle auf der Startseite eine andere Lektion.";

/** 403 mit `error: "Forbidden"` zeigt lib/client.ts als Meldung an, nicht als abgelaufene Anmeldung. */
export function noUser() {
  return NextResponse.json({ error: "Forbidden", details: NO_USER_MESSAGE }, { status: 403 });
}

function isUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export async function resolveLearner(requestHeaders: Headers): Promise<Learner | NextResponse> {
  const name = remoteUser(requestHeaders);
  if (!name) return noUser();
  const isAdmin = canManage(requestHeaders);
  const displayName = remoteDisplayName(requestHeaders, name);
  try {
    const user = await prisma.user.upsert({
      where: { remoteUser: name },
      create: { remoteUser: name, displayName, isAdmin },
      update: { displayName, isAdmin, lastSeenAt: new Date() },
      select: { id: true },
    });
    return { userId: user.id, isAdmin };
  } catch (error) {
    // Zwei Erstaufrufe gleichzeitig: der andere hat den Benutzer gerade angelegt.
    if (!isUniqueError(error)) throw error;
    const user = await prisma.user.findUnique({ where: { remoteUser: name }, select: { id: true } });
    if (!user) throw error;
    return { userId: user.id, isAdmin };
  }
}

/** Lektionen, die ein Benutzer sieht: Admins alle, sonst global oder für ihn freigeschaltete. */
export function visibleLessonWhere(learner: Learner): Prisma.LessonWhereInput {
  if (learner.isAdmin) return {};
  return { OR: [{ releasedToAll: true }, { releases: { some: { userId: learner.userId } } }] };
}

export interface ProgressState {
  box: number;
  lastAskedAt: Date | null;
}

/** Fehlt der Lernstand, gilt Fach 1, nie abgefragt (fällig) – wie bei einer neuen Vokabel. */
export function progressState(progress: ProgressState[] | ProgressState | null | undefined): ProgressState {
  const p = Array.isArray(progress) ? progress[0] : progress;
  return { box: p?.box ?? 1, lastAskedAt: p?.lastAskedAt ?? null };
}
