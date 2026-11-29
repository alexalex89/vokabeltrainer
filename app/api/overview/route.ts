import { prisma } from "@/lib/prisma";
import { badRequest, serverError } from "@/lib/api";
import { ERROR_WINDOW_DAYS, isDue, rankErrors } from "@/lib/leitner";
import { computeStreak } from "@/lib/stats";
import { LEITNER_BOXES, isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const language = req.nextUrl.searchParams.get("language");
  if (!isLanguage(language)) return badRequest("language must be latein or englisch");

  const now = new Date();
  const byLanguage = { lesson: { textbook: { language } } };

  try {
    const [vocabs, attempts, lessons, allDates] = await Promise.all([
      prisma.vocab.findMany({ where: byLanguage, select: { box: true, lastAskedAt: true } }),
      prisma.attempt.findMany({
        where: { createdAt: { gte: new Date(now.getTime() - ERROR_WINDOW_DAYS * DAY_MS) }, vocab: byLanguage },
        select: { vocabId: true, correct: true, createdAt: true },
      }),
      prisma.lesson.findMany({
        where: { textbook: { language } },
        orderBy: [{ textbook: { name: "asc" } }, { position: "asc" }, { createdAt: "asc" }],
        include: { textbook: { select: { name: true } }, _count: { select: { vocabs: true } } },
      }),
      // Lernserie: sprachübergreifend
      prisma.attempt.findMany({ select: { createdAt: true } }),
    ]);

    const boxes = Array.from({ length: LEITNER_BOXES }, () => 0);
    for (const v of vocabs) boxes[Math.min(Math.max(v.box, 1), LEITNER_BOXES) - 1]++;

    return NextResponse.json({
      total: vocabs.length,
      boxes,
      due: vocabs.filter((v) => isDue(v, now)).length,
      errors: rankErrors(attempts, now, Infinity).length,
      lessons: lessons.map((l) => ({ id: l.id, name: l.name, textbookName: l.textbook.name, count: l._count.vocabs })),
      streak: computeStreak(allDates.map((a) => a.createdAt), now),
    });
  } catch (error) {
    return serverError(error);
  }
}
