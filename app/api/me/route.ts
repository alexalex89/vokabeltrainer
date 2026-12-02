import { serverError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { resolveLearner } from "@/lib/learner";
import { learnerLanguages } from "@/lib/visibility";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Fächer des angemeldeten Benutzers (ALE-97): Klassenfächer plus Fächer einzeln erzwungen freier Lektionen. */
export async function GET(req: NextRequest) {
  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;
    const granted =
      learner.isAdmin || learner.classLanguages === null
        ? []
        : await prisma.textbook.findMany({
            where: { lessons: { some: { releases: { some: { userId: learner.userId, granted: true } } } } },
            select: { language: true },
          });
    return NextResponse.json({ languages: learnerLanguages(learner, granted.map((t) => t.language)) });
  } catch (error) {
    return serverError(error);
  }
}
