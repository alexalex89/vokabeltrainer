import { prisma } from "@/lib/prisma";
import { badRequest, notFound, serverError } from "@/lib/api";
import { berlinDayNumber } from "@/lib/leitner";
import { boxHistory, computeStreak, dailyActivity, rangeStart, tally } from "@/lib/stats";
import { LEITNER_BOXES, isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Statistik je Sprache, optional je Lektion. `days` (7–365, Standard 30) begrenzt den Verlauf und
 * die Werte "im Zeitraum"; `totals` und die Lektionstabelle gelten für die gesamte Historie.
 * `lessons` enthält immer alle Lektionen der Sprache. Die Lernserie zählt sprachübergreifend.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  if (!isLanguage(language)) return badRequest("language must be latein or englisch");
  const daysParam = sp.get("days");
  const days = daysParam === null ? 30 : Number(daysParam);
  if (!Number.isInteger(days) || days < 7 || days > 365) return badRequest("days must be an integer from 7 to 365");
  const lessonId = sp.get("lessonId") || null;

  const now = new Date();
  const byLanguage = { lesson: { textbook: { language } } };

  try {
    const [lessons, vocabs, attempts, allDates] = await Promise.all([
      prisma.lesson.findMany({
        where: { textbook: { language } },
        orderBy: [{ textbook: { name: "asc" } }, { position: "asc" }, { createdAt: "asc" }],
        include: { textbook: { select: { name: true } }, _count: { select: { vocabs: true } } },
      }),
      prisma.vocab.findMany({ where: byLanguage, select: { id: true, lessonId: true, box: true, createdAt: true } }),
      prisma.attempt.findMany({
        where: { vocab: byLanguage },
        select: { vocabId: true, mode: true, correct: true, box: true, createdAt: true },
      }),
      prisma.attempt.findMany({ select: { createdAt: true } }),
    ]);
    if (lessonId && !lessons.some((l) => l.id === lessonId)) return notFound();

    const lessonOf = new Map(vocabs.map((v) => [v.id, v.lessonId]));
    const scopedVocabs = lessonId ? vocabs.filter((v) => v.lessonId === lessonId) : vocabs;
    const scopedAttempts = lessonId ? attempts.filter((a) => lessonOf.get(a.vocabId) === lessonId) : attempts;
    const start = rangeStart(days, now);

    const perLesson = new Map(lessons.map((l) => [l.id, { boxes: Array.from({ length: LEITNER_BOXES }, () => 0), attempts: 0, correct: 0 }]));
    for (const v of vocabs) {
      const entry = perLesson.get(v.lessonId);
      if (entry) entry.boxes[Math.min(Math.max(v.box, 1), LEITNER_BOXES) - 1]++;
    }
    for (const a of attempts) {
      const entry = perLesson.get(lessonOf.get(a.vocabId) ?? "");
      if (!entry) continue;
      entry.attempts++;
      if (a.correct) entry.correct++;
    }

    const activity = dailyActivity(scopedAttempts, days, now);
    const boxes = boxHistory(scopedVocabs, scopedAttempts, days, now);

    return NextResponse.json({
      streak: computeStreak(allDates.map((a) => a.createdAt), now),
      totals: tally(scopedAttempts),
      recent: tally(scopedAttempts.filter((a) => berlinDayNumber(a.createdAt) >= start)),
      days: activity.map((d, i) => ({ ...d, boxes: boxes[i] })),
      lessons: lessons.map((l) => ({ id: l.id, name: l.name, textbookName: l.textbook.name, count: l._count.vocabs, ...perLesson.get(l.id)! })),
    });
  } catch (error) {
    return serverError(error);
  }
}
