import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, serverError } from "@/lib/api";
import { LESSON_NOT_RELEASED_MESSAGE, resolveLearner } from "@/lib/learner";
import {
  GRAMMAR_LOCKED_MESSAGE,
  WORD_NOT_USABLE_MESSAGE,
  checkAgainstLexeme,
  isAnswerUnlocked,
  loadLexeme,
  loadUnlocked,
  parseGrammarAnswer,
} from "@/lib/latin/grammar-api";
import { featuresFor } from "@/lib/latin/skills";
import { gradeBuild, gradeIdentify } from "@/lib/latin/tasks";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bewertet eine Formentrainer-Antwort (ALE-99) zustandslos: Das Wort wird frisch klassifiziert, die Formen neu erzeugt.
 * Jede Antwort landet in GrammarAttempt und zählt zur Lernserie. Die Freischaltung (ALE-100) wird ebenfalls neu ermittelt.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseGrammarAnswer(body);
  if (!parsed.ok) return badRequest(parsed.error);
  const a = parsed.value;

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;

    const loaded = await loadLexeme(learner, a.vocabId);
    if (!loaded.found) return NextResponse.json({ error: "Not found", details: LESSON_NOT_RELEASED_MESSAGE }, { status: 404 });
    if (!loaded.lexeme) return NextResponse.json({ error: "Conflict", details: WORD_NOT_USABLE_MESSAGE }, { status: 409 });
    const mismatch = checkAgainstLexeme(a, loaded.lexeme);
    if (mismatch) return badRequest(mismatch);

    const unlocked = await loadUnlocked(learner);
    if (!isAnswerUnlocked(a, loaded.lexeme, unlocked)) return NextResponse.json({ error: "Conflict", details: GRAMMAR_LOCKED_MESSAGE }, { status: 409 });

    const known = featuresFor(loaded.lexeme, unlocked);
    const result = Array.isArray(a.answer) ? gradeIdentify(loaded.lexeme, a.key, a.answer, known) : gradeBuild(loaded.lexeme, a.key, a.answer, known);
    await prisma.grammarAttempt.create({
      data: {
        userId: learner.userId,
        skillKey: a.skillKey,
        taskType: a.taskType,
        vocabId: a.vocabId,
        features: { key: a.key, answer: a.answer },
        correct: result.correct,
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}
