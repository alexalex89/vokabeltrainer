import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Params = RouteParams<{ id: string; userId: string }>;

/** Schaltet eine Lektion für einen einzelnen Benutzer frei (nur Admin, siehe proxy.ts). */
export async function PUT(_req: NextRequest, { params }: Params) {
  const { id, userId } = await params;
  try {
    const [lesson, user] = await Promise.all([
      prisma.lesson.findUnique({ where: { id }, select: { id: true } }),
      prisma.user.findUnique({ where: { id: userId }, select: { remoteUser: true } }),
    ]);
    if (!lesson || !user) return notFound();
    if (user.remoteUser === null) return badRequest("Der bisherige Lernstand ist kein Benutzer und bekommt keine Freigaben.");
    await prisma.lessonRelease.upsert({ where: { lessonId_userId: { lessonId: id, userId } }, create: { lessonId: id, userId }, update: {} });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}

/** Entzieht die Einzelfreigabe. Der Lernstand der Lektion bleibt erhalten. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id, userId } = await params;
  try {
    await prisma.lessonRelease.deleteMany({ where: { lessonId: id, userId } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}
