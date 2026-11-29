import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, serverError } from "@/lib/api";
import { gradeCard, type Answers } from "@/lib/grading";
import { LESSON_NOT_RELEASED_MESSAGE, progressState, resolveLearner, visibleLessonWhere } from "@/lib/learner";
import { nextBox } from "@/lib/leitner";
import { forGrading, solution } from "@/lib/practice";
import { FIELD_NAMES, isLanguage, isMode } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bewertet serverseitig und schreibt in den Lernstand des angemeldeten Benutzers (ALE-91). Nur der Leitner-Modus
 * verschiebt Fach und Fälligkeit (lastAskedAt); alle Modi zählen richtig/falsch und schreiben das Antwort-Log.
 * Vokabeln aus Lektionen, die der Benutzer nicht sieht, gibt es für ihn nicht (404).
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const vocabId = typeof body?.vocabId === "string" ? body.vocabId : null;
  if (!vocabId) return badRequest("vocabId is required");
  if (!isMode(body.mode)) return badRequest("mode must be leitner, test or errors");
  if (body.answers !== undefined && (typeof body.answers !== "object" || body.answers === null || Array.isArray(body.answers))) {
    return badRequest("answers must be an object");
  }

  const answers: Answers = {};
  for (const name of FIELD_NAMES) {
    const v = body.answers?.[name];
    if (typeof v === "string") answers[name] = v.slice(0, 500);
  }

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const { userId } = learner;

    const vocab = await prisma.vocab.findFirst({
      where: { id: vocabId, lesson: visibleLessonWhere(learner) },
      include: { lesson: { include: { textbook: true } }, progress: { where: { userId } } },
    });
    if (!vocab) return NextResponse.json({ error: "Not found", details: LESSON_NOT_RELEASED_MESSAGE }, { status: 404 });
    const language = vocab.lesson.textbook.language;
    if (!isLanguage(language)) return serverError(new Error(`invalid language ${language}`));

    const current = progressState(vocab.progress);
    const result = gradeCard(forGrading({ ...vocab, ...current }), language, answers);
    const leitner = body.mode === "leitner";
    const box = leitner ? nextBox(current.box, result.correct) : current.box;
    const counts = result.correct ? { correctCount: 1, wrongCount: 0 } : { correctCount: 0, wrongCount: 1 };
    const moved = leitner ? { box, lastAskedAt: new Date() } : {};

    await prisma.$transaction([
      prisma.progress.upsert({
        where: { userId_vocabId: { userId, vocabId: vocab.id } },
        create: { userId, vocabId: vocab.id, ...counts, ...moved },
        update: {
          ...(result.correct ? { correctCount: { increment: 1 } } : { wrongCount: { increment: 1 } }),
          ...moved,
        },
      }),
      prisma.attempt.create({ data: { vocabId: vocab.id, userId, mode: body.mode, correct: result.correct, box } }),
    ]);

    return NextResponse.json({ ...result, box, solution: solution(vocab) });
  } catch (error) {
    return serverError(error);
  }
}
