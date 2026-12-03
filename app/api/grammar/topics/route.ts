import { serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadUnlocked } from "@/lib/latin/grammar-api";
import { availableTopics } from "@/lib/latin/tasks";
import { availableExercises } from "@/lib/latin/sentences";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Formentrainer-Themen (ALE-100) und Satzübungen (ALE-103), die für den Benutzer freigeschaltet sind: Themenwahl und Startseite. */
export async function GET(req: NextRequest) {
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const unlocked = await loadUnlocked(learner);
    return NextResponse.json({ topics: availableTopics(unlocked), sentences: availableExercises(unlocked) });
  } catch (error) {
    return serverError(error);
  }
}
