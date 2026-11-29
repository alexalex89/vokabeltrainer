import { prisma } from "@/lib/prisma";
import { badRequest, notFound, serverError } from "@/lib/api";
import { exportBulkCsv } from "@/lib/csv";
import { MAX_BULK_LESSONS } from "@/lib/types";
import { toDraft } from "@/lib/vocab-input";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Sammel-Export markierter Lektionen als eine CSV (`?lesson=<id>&lesson=<id>…`), Reihenfolge wie in der Verwaltung. */
export async function GET(req: NextRequest) {
  const ids = [...new Set(req.nextUrl.searchParams.getAll("lesson").map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return badRequest("lesson is required");
  if (ids.length > MAX_BULK_LESSONS) return badRequest(`at most ${MAX_BULK_LESSONS} lessons`);

  try {
    const order = [{ position: "asc" as const }, { createdAt: "asc" as const }];
    const textbooks = await prisma.textbook.findMany({
      where: { lessons: { some: { id: { in: ids } } } },
      orderBy: [{ language: "asc" }, { name: "asc" }],
      include: { lessons: { where: { id: { in: ids } }, orderBy: order, include: { vocabs: { orderBy: order } } } },
    });
    if (textbooks.length === 0) return notFound();

    const rows = textbooks.flatMap((tb) => tb.lessons.flatMap((l) => l.vocabs.map((v) => ({ book: tb.name, lesson: l.name, vocab: toDraft(v) }))));
    return new NextResponse(exportBulkCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="vokabeln.csv"',
      },
    });
  } catch (error) {
    return serverError(error);
  }
}
