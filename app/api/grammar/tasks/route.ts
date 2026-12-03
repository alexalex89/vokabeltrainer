import { badRequest, serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadEntries, loadUnlocked } from "@/lib/latin/grammar-api";
import { TOPICS, buildTasks, isTopic, isTopicAvailable } from "@/lib/latin/tasks";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Eine Runde Formentrainer-Aufgaben (ALE-99) aus den Latein-Wörtern der für den Benutzer freigegebenen Lektionen, nur mit
 * freigeschalteter Grammatik (ALE-100). Gesperrtes Thema: leere Runde mit `locked: true`.
 */
export async function GET(req: NextRequest) {
  const topic = req.nextUrl.searchParams.get("topic");
  if (!isTopic(topic)) return badRequest(`topic must be one of: ${TOPICS.join(", ")}`);
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const unlocked = await loadUnlocked(learner);
    if (!isTopicAvailable(topic, unlocked)) return NextResponse.json({ tasks: [], locked: true });
    const entries = await loadEntries(learner);
    return NextResponse.json({ tasks: buildTasks(topic, entries, unlocked) });
  } catch (error) {
    return serverError(error);
  }
}
