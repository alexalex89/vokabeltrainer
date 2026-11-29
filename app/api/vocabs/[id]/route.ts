import { prisma } from "@/lib/prisma";
import { badRequest, isNotFoundError, notFound, parseBody, serverError, type RouteParams } from "@/lib/api";
import { parseVocabDraft } from "@/lib/vocab-input";
import { LEITNER_BOXES } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

/** Ersetzt die Vokabelfelder; optional `box` (1–5), z. B. um eine Vokabel zurückzusetzen. */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const parsed = parseVocabDraft(body);
  if (!parsed.ok) return badRequest(parsed.error);

  const data: Record<string, unknown> = { ...parsed.value };
  if (body.box !== undefined) {
    if (!Number.isInteger(body.box) || body.box < 1 || body.box > LEITNER_BOXES) return badRequest(`box must be 1-${LEITNER_BOXES}`);
    data.box = body.box;
  }

  try {
    return NextResponse.json(await prisma.vocab.update({ where: { id }, data }));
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
