import { badRequest, notFound, serverError } from "@/lib/api";
import { LESSON_NOT_VISIBLE_MESSAGE, resolveLearner } from "@/lib/learner";
import { lessonGrammar } from "@/lib/latin/grammar-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Grammatik einer Lektion einprägen (ALE-102): was eine für den Benutzer sichtbare Latein-Lektion neu einführt, mit
 * Regeln, Mustertabellen, Beispielwörtern und Themen zum Üben – nur freigeschaltete Grammatik. Ändert keinen Lernstand;
 * die Wörter der Lektion werden wie überall beim Lesen nachklassifiziert (`syncLexemes`).
 */
export async function GET(req: NextRequest) {
  const lessonId = req.nextUrl.searchParams.get("lessonId");
  if (!lessonId) return badRequest("lessonId is required");
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const body = await lessonGrammar(learner, lessonId);
    return body ? NextResponse.json(body) : notFound(LESSON_NOT_VISIBLE_MESSAGE);
  } catch (error) {
    return serverError(error);
  }
}
