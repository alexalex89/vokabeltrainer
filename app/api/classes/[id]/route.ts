import { prisma } from "@/lib/prisma";
import { badRequest, isNotFoundError, notFound, parseBody, requiredString, serverError, type RouteParams } from "@/lib/api";
import { DUPLICATE_CLASS, INVALID_LANGUAGES, isUniqueError, parseLanguageList } from "@/lib/classes";
import type { Language } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

/** Klasse umbenennen oder ihre Fächer ändern (ALE-97, nur Admin, siehe proxy.ts). */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const data: { name?: string; languages?: Language[] } = {};
  if (body?.name !== undefined) {
    const name = requiredString(body.name);
    if (!name) return badRequest("name must not be empty");
    data.name = name;
  }
  if (body?.languages !== undefined) {
    const languages = parseLanguageList(body.languages);
    if (!languages) return badRequest(INVALID_LANGUAGES);
    data.languages = languages;
  }

  try {
    await prisma.schoolClass.update({ where: { id }, data });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (isNotFoundError(error)) return notFound();
    return isUniqueError(error) ? badRequest(DUPLICATE_CLASS) : serverError(error);
  }
}

/** Löscht die Klasse samt Klassenfreigaben. Ihre Benutzer sind danach ohne Klasse (onDelete: SetNull), Lernstand bleibt. */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  try {
    await prisma.schoolClass.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return isNotFoundError(error) ? notFound() : serverError(error);
  }
}
