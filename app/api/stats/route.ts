import { badRequest, notFound, serverError } from "@/lib/api";
import { resolveLearner, visibleLessonWhere } from "@/lib/learner";
import { LANGUAGES, isLanguage } from "@/lib/types";
import { loadStats, parseDays } from "@/lib/user-stats";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Statistik des angemeldeten Benutzers über seine sichtbaren Lektionen (siehe lib/user-stats.ts). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  if (!isLanguage(language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);
  const days = parseDays(sp.get("days"));
  if (days === null) return badRequest("days must be an integer from 7 to 365");
  const lessonId = sp.get("lessonId") || null;

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const stats = await loadStats({ userId: learner.userId, lessonWhere: visibleLessonWhere(learner), language, days, lessonId });
    return stats ? NextResponse.json(stats) : notFound();
  } catch (error) {
    return serverError(error);
  }
}
