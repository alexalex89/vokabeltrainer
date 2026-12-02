import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, requiredString, serverError } from "@/lib/api";
import { DUPLICATE_CLASS, INVALID_LANGUAGES, isUniqueError, parseLanguageList } from "@/lib/classes";
import { parseLanguages } from "@/lib/visibility";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Klassen mit Fächern, Zahl der Benutzer und freigegebenen Lektionen (ALE-97, nur Admin, siehe proxy.ts). */
export async function GET() {
  try {
    const classes = await prisma.schoolClass.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { users: true } }, releases: { select: { lessonId: true } } },
    });
    return NextResponse.json(
      classes.map((c) => ({
        id: c.id,
        name: c.name,
        languages: parseLanguages(c.languages),
        userCount: c._count.users,
        lessonIds: c.releases.map((r) => r.lessonId),
      })),
    );
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const name = requiredString(body?.name);
  if (!name) return badRequest("name is required");
  const languages = body?.languages === undefined ? [] : parseLanguageList(body.languages);
  if (!languages) return badRequest(INVALID_LANGUAGES);
  try {
    const created = await prisma.schoolClass.create({ data: { name, languages } });
    return NextResponse.json({ id: created.id, name: created.name, languages, userCount: 0, lessonIds: [] }, { status: 201 });
  } catch (error) {
    return isUniqueError(error) ? badRequest(DUPLICATE_CLASS) : serverError(error);
  }
}
