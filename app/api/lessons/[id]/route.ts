import { prisma } from "@/lib/prisma";
import { badRequest, isNotFoundError, notFound, parseBody, requiredString, serverError, type RouteParams } from "@/lib/api";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const lesson = await prisma.lesson.findUnique({ where: { id }, include: { textbook: true } });
    return lesson ? NextResponse.json(lesson) : notFound();
  } catch (error) {
    return serverError(error);
  }
}

export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const data: { name?: string; position?: number; releasedToAll?: boolean } = {};
  if (body?.name !== undefined) {
    const name = requiredString(body.name);
    if (!name) return badRequest("name must not be empty");
    data.name = name;
  }
  if (body?.position !== undefined) {
    if (!Number.isInteger(body.position) || body.position < 0) return badRequest("position must be a non-negative integer");
    data.position = body.position;
  }
  // Freigabe für alle (ALE-91); Einzelfreigaben unter /api/lessons/[id]/releases/[userId]
  if (body?.releasedToAll !== undefined) {
    if (typeof body.releasedToAll !== "boolean") return badRequest("releasedToAll must be a boolean");
    data.releasedToAll = body.releasedToAll;
  }

  try {
    return NextResponse.json(await prisma.lesson.update({ where: { id }, data }));
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}

/** Löscht die Lektion samt Vokabeln und Antwort-Log (onDelete: Cascade). */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await prisma.lesson.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}
