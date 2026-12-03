import { prisma } from "@/lib/prisma";
import { badRequest, serverError } from "@/lib/api";
import { LESSON_ORDER, progressState, resolveLearner, visibleLessonWhere } from "@/lib/learner";
import { isSkillKey } from "@/lib/latin/skills";
import { ERROR_WINDOW_DAYS, isDue, rankErrors } from "@/lib/leitner";
import { computeStreak } from "@/lib/stats";
import { practiceDates } from "@/lib/user-stats";
import { LEITNER_BOXES, LANGUAGES, isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Startseite des angemeldeten Benutzers: nur seine sichtbaren Lektionen und sein eigener Lernstand (ALE-91). */
export async function GET(req: NextRequest) {
  const language = req.nextUrl.searchParams.get("language");
  if (!isLanguage(language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);

  const now = new Date();

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const { userId } = learner;
    const visible = { ...visibleLessonWhere(learner), textbook: { language } };

    const [vocabs, attempts, lessons, allDates] = await Promise.all([
      prisma.vocab.findMany({ where: { lesson: visible }, select: { progress: { where: { userId }, select: { box: true, lastAskedAt: true } } } }),
      prisma.attempt.findMany({
        where: { userId, createdAt: { gte: new Date(now.getTime() - ERROR_WINDOW_DAYS * DAY_MS) }, vocab: { lesson: visible } },
        select: { vocabId: true, correct: true, createdAt: true },
      }),
      prisma.lesson.findMany({
        where: visible,
        orderBy: LESSON_ORDER,
        include: { textbook: { select: { name: true } }, _count: { select: { vocabs: true } }, skills: { select: { skillKey: true } } },
      }),
      // Lernserie: sprachübergreifend, alle eigenen Antworten inkl. Formentrainer (auch aus inzwischen gesperrten Lektionen)
      practiceDates(userId),
    ]);

    const states = vocabs.map((v) => progressState(v.progress));
    const boxes = Array.from({ length: LEITNER_BOXES }, () => 0);
    for (const v of states) boxes[Math.min(Math.max(v.box, 1), LEITNER_BOXES) - 1]++;

    return NextResponse.json({
      total: states.length,
      boxes,
      due: states.filter((v) => isDue(v, now)).length,
      errors: rankErrors(attempts, now, Infinity).length,
      // ALE-102: `grammar` = Latein-Lektion mit Fertigkeiten, Einstieg „Grammatik ansehen“
      lessons: lessons.map((l) => ({
        id: l.id,
        name: l.name,
        textbookName: l.textbook.name,
        count: l._count.vocabs,
        grammar: language === "latein" && l.skills.some((s) => isSkillKey(s.skillKey)),
      })),
      streak: computeStreak(allDates, now),
    });
  } catch (error) {
    return serverError(error);
  }
}
