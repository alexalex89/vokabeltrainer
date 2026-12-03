import { prisma } from "@/lib/prisma";
import { notFound, serverError, type RouteParams } from "@/lib/api";
import { lessonGrammarReport } from "@/lib/latin/grammar-api";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Formentrainer (ALE-99): welche Wörter einer Latein-Lektion übersprungen werden und warum. Nur Admin (proxy.ts). */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const lesson = await prisma.lesson.findUnique({ where: { id }, include: { textbook: { select: { language: true } } } });
    if (!lesson) return notFound();
    if (lesson.textbook.language !== "latein") return NextResponse.json({ applicable: false });
    return NextResponse.json({ applicable: true, ...(await lessonGrammarReport(id)) });
  } catch (error) {
    return serverError(error);
  }
}
