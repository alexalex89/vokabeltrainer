import { serverError } from "@/lib/api";
import { resolveLearner } from "@/lib/learner";
import { learnerTexts } from "@/lib/latin/text-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Freigegebene Lateintexte zum Übersetzen (ALE-105). Lernbar (proxy.ts) und deshalb nur GET: Erzeugen, Speichern,
 * Freigeben und Verwerfen liegen unter /api/texts/manage und bleiben Admins vorbehalten. Ohne Bestimmungen und Rollen.
 */
export async function GET(req: NextRequest) {
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    return NextResponse.json({ texts: await learnerTexts(learner) });
  } catch (error) {
    return serverError(error);
  }
}
