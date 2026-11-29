import { prisma } from "@/lib/prisma";
import { badRequest, notFound, parseBody, serverError } from "@/lib/api";
import { gradeCard, type Answers } from "@/lib/grading";
import { nextBox } from "@/lib/leitner";
import { forGrading, solution } from "@/lib/practice";
import { FIELD_NAMES, isLanguage, isMode } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bewertet serverseitig. Nur der Leitner-Modus verschiebt das Fach und die Fälligkeit (lastAskedAt);
 * alle Modi zählen richtig/falsch und schreiben das Antwort-Log.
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
    const vocab = await prisma.vocab.findUnique({ where: { id: vocabId }, include: { lesson: { include: { textbook: true } } } });
    if (!vocab) return notFound();
    const language = vocab.lesson.textbook.language;
    if (!isLanguage(language)) return serverError(new Error(`invalid language ${language}`));

    const result = gradeCard(forGrading(vocab), language, answers);
    const leitner = body.mode === "leitner";
    const box = leitner ? nextBox(vocab.box, result.correct) : vocab.box;

    await prisma.$transaction([
      prisma.vocab.update({
        where: { id: vocab.id },
        data: {
          ...(result.correct ? { correctCount: { increment: 1 } } : { wrongCount: { increment: 1 } }),
          ...(leitner ? { box, lastAskedAt: new Date() } : {}),
        },
      }),
      prisma.attempt.create({ data: { vocabId: vocab.id, mode: body.mode, correct: result.correct, box } }),
    ]);

    return NextResponse.json({ ...result, box, solution: solution(vocab) });
  } catch (error) {
    return serverError(error);
  }
}
