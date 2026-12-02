import { prisma } from "@/lib/prisma";
import { badRequest, notFound, serverError } from "@/lib/api";
import { progressState, resolveLearner, visibleLessonWhere } from "@/lib/learner";
import { ERROR_WINDOW_DAYS, pickSession, rankErrors } from "@/lib/leitner";
import { toCard } from "@/lib/practice";
import { LANGUAGES, isLanguage, isMode } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;
const order = [{ position: "asc" as const }, { createdAt: "asc" as const }];

/** Karten aus den für den Benutzer sichtbaren Lektionen, Fach und Fälligkeit aus seinem eigenen Lernstand (ALE-91). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  const mode = sp.get("mode") ?? "leitner";
  const lessonId = sp.get("lessonId") || null;
  if (!isLanguage(language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);
  if (!isMode(mode)) return badRequest("mode must be leitner, test or errors");
  if (mode === "test" && !lessonId) return badRequest("lessonId is required in test mode");

  const now = new Date();

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const { userId } = learner;
    const visible = { ...visibleLessonWhere(learner), textbook: { language } };

    if (lessonId) {
      const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, ...visible } });
      if (!lesson) return notFound();
    }
    const scope = { lesson: lessonId ? { id: lessonId, ...visible } : visible };
    const include = { lesson: { select: { name: true } }, progress: { where: { userId } } } as const;

    let vocabs;
    if (mode === "errors") {
      const attempts = await prisma.attempt.findMany({
        where: { userId, createdAt: { gte: new Date(now.getTime() - ERROR_WINDOW_DAYS * DAY_MS) }, vocab: scope },
        select: { vocabId: true, correct: true, createdAt: true },
      });
      const ids = rankErrors(attempts, now);
      const found = await prisma.vocab.findMany({ where: { id: { in: ids } }, include });
      const byId = new Map(found.map((v) => [v.id, v]));
      vocabs = ids.map((id) => byId.get(id)).filter((v) => v !== undefined);
    } else {
      const all = (await prisma.vocab.findMany({ where: scope, include, orderBy: order })).map((v) => ({ ...v, ...progressState(v.progress) }));
      vocabs = pickSession(mode, all, now, { lessonId });
    }

    return NextResponse.json({ cards: vocabs.map((v) => toCard(v, language)) });
  } catch (error) {
    return serverError(error);
  }
}
