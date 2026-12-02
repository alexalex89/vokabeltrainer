import { prisma } from "@/lib/prisma";
import { badRequest, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { languageError, parseVocabDraft } from "@/lib/vocab-input";
import type { VocabDraft } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

const MAX_BULK_ITEMS = 500;

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson) return notFound();
    const vocabs = await prisma.vocab.findMany({
      where: { lessonId: id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json(vocabs);
  } catch (error) {
    return serverError(error);
  }
}

/** Eine Vokabel oder `{ items: [...] }` (Speichern aus der Prüfansicht). Alles oder nichts. */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const rawItems: unknown[] = Array.isArray(body?.items) ? body.items : [body];
  if (rawItems.length === 0) return badRequest("items must not be empty");
  if (rawItems.length > MAX_BULK_ITEMS) return badRequest(`at most ${MAX_BULK_ITEMS} items per request`);

  const drafts: VocabDraft[] = [];
  for (const [i, raw] of rawItems.entries()) {
    const parsed = parseVocabDraft(raw);
    if (!parsed.ok) return badRequest(rawItems.length > 1 ? `Eintrag ${i + 1}: ${parsed.error}` : parsed.error);
    drafts.push(parsed.value);
  }

  try {
    const lesson = await prisma.lesson.findUnique({ where: { id }, include: { textbook: { select: { language: true } } } });
    if (!lesson) return notFound();
    for (const [i, draft] of drafts.entries()) {
      const error = languageError(draft, lesson.textbook.language);
      if (error) return badRequest(drafts.length > 1 ? `Eintrag ${i + 1}: ${error}` : error);
    }
    const start = await prisma.vocab.count({ where: { lessonId: id } });
    const result = await prisma.vocab.createMany({
      data: drafts.map((d, i) => ({ ...d, lessonId: id, position: start + i })),
    });
    return NextResponse.json({ created: result.count }, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
