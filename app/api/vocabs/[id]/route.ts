import { prisma } from "@/lib/prisma";
import { badRequest, isNotFoundError, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { languageError, parseVocabDraft } from "@/lib/vocab-input";
import { NextRequest, NextResponse } from "next/server";

/** Ersetzt die Vokabelfelder. Das Fach gehört seit ALE-91 zum Lernstand jedes Benutzers und wird hier nicht gesetzt. */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const parsed = parseVocabDraft(body);
  if (!parsed.ok) return badRequest(parsed.error);

  try {
    const vocab = await prisma.vocab.findUnique({ where: { id }, select: { lesson: { select: { textbook: { select: { language: true } } } } } });
    if (!vocab) return notFound();
    const error = languageError(parsed.value, vocab.lesson.textbook.language);
    if (error) return badRequest(error);
    return NextResponse.json(await prisma.vocab.update({ where: { id }, data: parsed.value }));
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}

export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await prisma.vocab.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}
