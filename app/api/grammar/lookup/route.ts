import { notFound, serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { loadEntries, loadUnlocked, lookupOverview, lookupWord } from "@/lib/latin/grammar-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Nachschlagen (ALE-101): ohne `vocabId` Wortliste und Regeltexte, mit `vocabId` Formentabelle und Regeln eines Wortes –
 * nur Wörter der für den Benutzer freigegebenen Latein-Lektionen und nur freigeschaltete Merkmale.
 */
export async function GET(req: NextRequest) {
  const vocabId = req.nextUrl.searchParams.get("vocabId");
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const [unlocked, entries] = await Promise.all([loadUnlocked(learner), loadEntries(learner)]);
    if (vocabId === null) return NextResponse.json(lookupOverview(entries, unlocked));
    const found = lookupWord(entries, unlocked, vocabId);
    return found ? NextResponse.json(found) : notFound("Dieses Wort gibt es zum Nachschlagen gerade nicht.");
  } catch (error) {
    return serverError(error);
  }
}
