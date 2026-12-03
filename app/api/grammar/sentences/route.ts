import { badRequest, serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadEntries, loadUnlocked } from "@/lib/latin/grammar-api";
import { SENTENCE_EXERCISES, buildSentenceTasks, isExerciseAvailable, isSentenceExercise } from "@/lib/latin/sentences";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Eine Runde Satzaufgaben (ALE-103) aus den Latein-Wörtern der für den Benutzer freigegebenen Lektionen, nur mit
 * freigeschalteter Grammatik. Gesperrte Übung: leere Runde mit `locked: true`. Die Aufgaben enthalten keine Lösung.
 */
export async function GET(req: NextRequest) {
  const exercise = req.nextUrl.searchParams.get("exercise");
  if (!isSentenceExercise(exercise)) return badRequest(`exercise must be one of: ${SENTENCE_EXERCISES.join(", ")}`);
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const unlocked = await loadUnlocked(learner);
    if (!isExerciseAvailable(exercise, unlocked)) return NextResponse.json({ tasks: [], locked: true });
    const entries = await loadEntries(learner);
    return NextResponse.json({ tasks: buildSentenceTasks(exercise, entries, unlocked) });
  } catch (error) {
    return serverError(error);
  }
}
