import { prisma } from "@/lib/prisma";
import { badRequest, notFound, serverError } from "@/lib/api";
import { ERROR_WINDOW_DAYS, pickSession, rankErrors } from "@/lib/leitner";
import { toCard } from "@/lib/practice";
import { isLanguage, isMode } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;
const include = { lesson: { select: { name: true } } } as const;
const order = [{ position: "asc" as const }, { createdAt: "asc" as const }];

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  const mode = sp.get("mode") ?? "leitner";
  const lessonId = sp.get("lessonId") || null;
  if (!isLanguage(language)) return badRequest("language must be latein or englisch");
  if (!isMode(mode)) return badRequest("mode must be leitner, test or errors");
  if (mode === "test" && !lessonId) return badRequest("lessonId is required in test mode");

  const now = new Date();
  const byLanguage = { lesson: { textbook: { language } } };

  try {
    if (lessonId) {
      const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, textbook: { language } } });
      if (!lesson) return notFound();
    }

    let vocabs;
    if (mode === "test") {
      vocabs = await prisma.vocab.findMany({ where: { lessonId: lessonId! }, include, orderBy: order });
    } else if (mode === "leitner") {
      const all = await prisma.vocab.findMany({
        where: lessonId ? { lessonId } : byLanguage,
        include,
        orderBy: order,
      });
      vocabs = pickSession("leitner", all, now, { lessonId });
    } else {
      const attempts = await prisma.attempt.findMany({
        where: {
          createdAt: { gte: new Date(now.getTime() - ERROR_WINDOW_DAYS * DAY_MS) },
          vocab: lessonId ? { lessonId } : byLanguage,
        },
        select: { vocabId: true, correct: true, createdAt: true },
      });
      const ids = rankErrors(attempts, now);
      const found = await prisma.vocab.findMany({ where: { id: { in: ids } }, include });
      const byId = new Map(found.map((v) => [v.id, v]));
      vocabs = ids.map((id) => byId.get(id)).filter((v) => v !== undefined);
    }

    return NextResponse.json({ cards: vocabs.map((v) => toCard(v, language)) });
  } catch (error) {
    return serverError(error);
  }
}
