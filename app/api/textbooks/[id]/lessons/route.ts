import { prisma } from "@/lib/prisma";
import { badRequest, notFound, parseBody, requiredString, serverError, type RouteParams } from "@/lib/api";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    const textbook = await prisma.textbook.findUnique({ where: { id } });
    if (!textbook) return notFound();
    const lessons = await prisma.lesson.findMany({
      where: { textbookId: id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { vocabs: true } } },
    });
    return NextResponse.json(lessons);
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const name = requiredString(body?.name);
  if (!name) return badRequest("name is required");

  try {
    const textbook = await prisma.textbook.findUnique({ where: { id } });
    if (!textbook) return notFound();
    const position = await prisma.lesson.count({ where: { textbookId: id } });
    const lesson = await prisma.lesson.create({ data: { textbookId: id, name, position } });
    return NextResponse.json(lesson, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
