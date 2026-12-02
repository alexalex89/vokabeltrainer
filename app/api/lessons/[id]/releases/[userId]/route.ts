import { badRequest, notFound, serverError, type RouteParams } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Params = RouteParams<{ id: string; userId: string }>;

/**
 * Überschreibt die Freigabe einer Lektion für einen einzelnen Benutzer (nur Admin, siehe proxy.ts).
 * Body `{ granted: false }` sperrt sie für ihn (ALE-97); ohne Body oder mit `granted: true` ist sie für ihn frei.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const { id, userId } = await params;
  const text = await req.text();
  let granted = true;
  if (text.trim()) {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (body !== null && (typeof body !== "object" || Array.isArray(body))) return badRequest("body must be an object");
    const value = (body as { granted?: unknown } | null)?.granted;
    if (value !== undefined && typeof value !== "boolean") return badRequest("granted must be a boolean");
    granted = value ?? true;
  }
  try {
    const [lesson, user] = await Promise.all([
      prisma.lesson.findUnique({ where: { id }, select: { id: true } }),
      prisma.user.findUnique({ where: { id: userId }, select: { remoteUser: true } }),
    ]);
    if (!lesson || !user) return notFound();
    if (user.remoteUser === null) return badRequest("Der bisherige Lernstand ist kein Benutzer und bekommt keine Freigaben.");
    await prisma.lessonRelease.upsert({ where: { lessonId_userId: { lessonId: id, userId } }, create: { lessonId: id, userId, granted }, update: { granted } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}

/** Entfernt die Überschreibung: Es gilt wieder die Freigabe der Klasse bzw. "für alle". Der Lernstand bleibt erhalten. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id, userId } = await params;
  try {
    await prisma.lessonRelease.deleteMany({ where: { lessonId: id, userId } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return serverError(error);
  }
}
