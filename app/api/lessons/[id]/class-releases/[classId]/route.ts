import { notFound, serverError, type RouteParams } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Params = RouteParams<{ id: string; classId: string }>;

/** Schaltet eine Lektion für alle Benutzer einer Klasse frei (ALE-97, nur Admin, siehe proxy.ts). */
export async function PUT(_req: NextRequest, { params }: Params) {
  const { id, classId } = await params;
  try {
    const [lesson, schoolClass] = await Promise.all([
      prisma.lesson.findUnique({ where: { id }, select: { id: true } }),
      prisma.schoolClass.findUnique({ where: { id: classId }, select: { id: true } }),
    ]);
    if (!lesson || !schoolClass) return notFound();
    await prisma.classLessonRelease.upsert({ where: { classId_lessonId: { classId, lessonId: id } }, create: { classId, lessonId: id }, update: {} });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}

/** Entzieht die Klassenfreigabe. Der Lernstand bleibt erhalten. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id, classId } = await params;
  try {
    await prisma.classLessonRelease.deleteMany({ where: { classId, lessonId: id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}
