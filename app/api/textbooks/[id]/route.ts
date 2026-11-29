import { prisma } from "@/lib/prisma";
import { badRequest, isNotFoundError, notFound, parseBody, requiredString, serverError, type RouteParams } from "@/lib/api";
import { NextRequest, NextResponse } from "next/server";

/** Die Sprache eines Schulbuchs ist nach dem Anlegen fest, weil die Vokabelfelder davon abhängen. */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const data: { name?: string; layoutHint?: string } = {};
  if (body?.name !== undefined) {
    const name = requiredString(body.name);
    if (!name) return badRequest("name must not be empty");
    data.name = name;
  }
  if (body?.layoutHint !== undefined) {
    if (typeof body.layoutHint !== "string") return badRequest("layoutHint must be a string");
    data.layoutHint = body.layoutHint.trim();
  }

  try {
    return NextResponse.json(await prisma.textbook.update({ where: { id }, data }));
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}

/** Löscht das Schulbuch samt Lektionen, Vokabeln und Antwort-Log (onDelete: Cascade). */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await prisma.textbook.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}
