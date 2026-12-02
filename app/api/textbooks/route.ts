import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, requiredString, serverError } from "@/lib/api";
import { LANGUAGES, isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const textbooks = await prisma.textbook.findMany({
      orderBy: [{ language: "asc" }, { name: "asc" }],
      include: {
        lessons: {
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          // Einzelfreigaben zählen nur, wenn sie freischalten (ALE-97: granted = false sperrt)
          include: { _count: { select: { vocabs: true, releases: { where: { granted: true } }, classReleases: true } } },
        },
      },
    });
    return NextResponse.json(textbooks);
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;

  const name = requiredString(body?.name);
  if (!name) return badRequest("name is required");
  if (!isLanguage(body.language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);

  try {
    const textbook = await prisma.textbook.create({
      data: { name, language: body.language, layoutHint: typeof body.layoutHint === "string" ? body.layoutHint.trim() : "" },
    });
    return NextResponse.json(textbook, { status: 201 });
  } catch (error) {
    return serverError(error);
  }
}
