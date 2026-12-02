import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { LANGUAGES, isLanguage } from "@/lib/types";
import { loadStats, parseDays } from "@/lib/user-stats";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Statistik eines Benutzers für Admins: alle Lektionen, auch gesperrte mit erhaltenem Lernstand (nur Admin, siehe proxy.ts). */
export async function GET(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  if (!isLanguage(language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);
  const days = parseDays(sp.get("days"));
  if (days === null) return badRequest("days must be an integer from 7 to 365");
  const lessonId = sp.get("lessonId") || null;

  try {
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) return notFound();
    const stats = await loadStats({ userId: user.id, lessonWhere: {}, language, days, lessonId });
    return stats ? NextResponse.json(stats) : notFound();
  } catch (error) {
    return serverError(error);
  }
}
