import { serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadEntries, loadGrammarProgress, loadUnlocked } from "@/lib/latin/grammar-api";
import { buildDueRound } from "@/lib/latin/due";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * „Fällige Grammatik“ (ALE-101): eine Runde aus fälligen bzw. schwachen Fertigkeiten des Benutzers, nur mit
 * freigeschalteter Grammatik und den Wörtern seiner freigegebenen Latein-Lektionen. Leere Runde mit `reason`.
 */
export async function GET(req: NextRequest) {
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const [unlocked, entries, progress] = await Promise.all([loadUnlocked(learner), loadEntries(learner), loadGrammarProgress(learner.userId)]);
    const { tasks, reason } = buildDueRound(entries, unlocked, progress, new Date());
    return NextResponse.json(reason ? { tasks, reason } : { tasks });
  } catch (error) {
    return serverError(error);
  }
}
