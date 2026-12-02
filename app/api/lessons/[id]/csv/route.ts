import { prisma } from "@/lib/prisma";
import { badRequest, exceedsContentLength, notFound, payloadTooLarge, serverError, type RouteParams } from "@/lib/api";
import { exportCsv, importCsv } from "@/lib/csv";
import { toDraft } from "@/lib/vocab-input";
import { NextRequest, NextResponse } from "next/server";

const MAX_CSV_BYTES = 1_000_000;

function fileName(name: string): string {
  const safe = name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "");
  return `${safe || "lektion"}.csv`;
}

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson) return notFound();
    const vocabs = await prisma.vocab.findMany({
      where: { lessonId: id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return new NextResponse(exportCsv(vocabs.map(toDraft)), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName(lesson.name)}"`,
      },
    });
  } catch (error) {
    return serverError(error);
  }
}

/** Liest CSV (Request-Body als Text) und gibt Entwürfe für die Prüfansicht zurück. Speichert nichts. */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  if (exceedsContentLength(req, MAX_CSV_BYTES)) return payloadTooLarge("CSV ist zu groß (max. 1 MB)");
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > MAX_CSV_BYTES) return payloadTooLarge("CSV ist zu groß (max. 1 MB)");
  if (!text.trim()) return badRequest("CSV ist leer");

  try {
    const lesson = await prisma.lesson.findUnique({ where: { id }, include: { textbook: { select: { language: true } } } });
    if (!lesson) return notFound();
    return NextResponse.json(importCsv(text, lesson.textbook.language));
  } catch (error) {
    return serverError(error);
  }
}
