import { prisma } from "@/lib/prisma";
import { badRequest, notFound, serverError } from "@/lib/api";
import { LESSON_NOT_VISIBLE_MESSAGE, resolveLearner, visibleLessonWhere } from "@/lib/learner";
import { toStudyVocab, type StudyLesson } from "@/lib/study";
import { LANGUAGES, isLanguage } from "@/lib/types";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Einprägen (ALE-96): alle Vokabeln einer für den Benutzer sichtbaren Lektion, mit Lösungen, in Buchreihenfolge.
 * Nur lesend – Fächer, Antworten und Lernserie bleiben unverändert.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const language = sp.get("language");
  const lessonId = sp.get("lessonId");
  if (!isLanguage(language)) return badRequest(`language must be one of: ${LANGUAGES.join(", ")}`);
  if (!lessonId) return badRequest("lessonId is required");

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;

    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, ...visibleLessonWhere(learner), textbook: { language } },
      include: { textbook: { select: { name: true } } },
    });
    if (!lesson) return notFound(LESSON_NOT_VISIBLE_MESSAGE);

    const vocabs = await prisma.vocab.findMany({ where: { lessonId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    const body: StudyLesson = {
      lesson: { id: lesson.id, name: lesson.name, textbookName: lesson.textbook.name },
      vocabs: vocabs.map(toStudyVocab),
    };
    return NextResponse.json(body);
  } catch (error) {
    return serverError(error);
  }
}
