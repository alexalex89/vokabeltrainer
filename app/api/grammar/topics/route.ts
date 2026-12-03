import { serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadUnlocked } from "@/lib/latin/grammar-api";
import { availableTopics } from "@/lib/latin/tasks";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Formentrainer-Themen, die für den Benutzer freigeschaltet sind (ALE-100): Themenwahl und Startseite. */
export async function GET(req: NextRequest) {
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    return NextResponse.json({ topics: availableTopics(await loadUnlocked(learner)) });
  } catch (error) {
    return serverError(error);
  }
}
