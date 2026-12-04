import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, serverError } from "@/lib/api";
import { LESSON_NOT_RELEASED_MESSAGE, resolveLearner } from "@/lib/learner";
import { GRAMMAR_LOCKED_MESSAGE, WORD_NOT_USABLE_MESSAGE, loadUnlocked, loadWords, parseLemmaAnswer } from "@/lib/latin/grammar-api";
import { featuresFor } from "@/lib/latin/skills";
import { recordGrammarProgress } from "@/lib/latin/progress";
import { checkLemma, gradeLemma, lemmaSkills, type LemmaCandidate } from "@/lib/latin/tasks";
import { plain } from "@/lib/latin/forms";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bewertet eine Form → Lernform-Aufgabe (ALE-104) zustandslos: Kandidaten frisch aus den sichtbaren Latein-Lektionen
 * laden und klassifizieren, Freischaltung neu ermitteln. Die Antwort landet in GrammarAttempt (Lernserie) und im
 * Lernstand der Fertigkeiten des Wortes, zu dem die Form gehört, Modus „erkennen“.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseLemmaAnswer(body);
  if (!parsed.ok) return badRequest(parsed.error);
  const a = parsed.value;

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;

    const loaded = await loadWords(learner, a.candidates);
    if (!loaded.found) return NextResponse.json({ error: "Not found", details: LESSON_NOT_RELEASED_MESSAGE }, { status: 404 });
    const words = a.candidates.map((id) => loaded.words.get(id)!);
    if (words.some((w) => !w.lexeme)) return NextResponse.json({ error: "Conflict", details: WORD_NOT_USABLE_MESSAGE }, { status: 409 });

    const unlocked = await loadUnlocked(learner);
    const check = checkLemma(a.skillKey, a.form, words.map((w) => w.lexeme!), unlocked);
    if (!check.ok) return check.status === 409 ? NextResponse.json({ error: "Conflict", details: GRAMMAR_LOCKED_MESSAGE }, { status: 409 }) : badRequest(check.error);

    const candidates: LemmaCandidate[] = words.map((w) => ({ lex: w.lexeme!, term: w.term, meanings: w.meanings, known: featuresFor(w.lexeme!, unlocked) }));
    const result = gradeLemma(a.form, candidates, a.lemma, a.meaning);
    const skills = lemmaSkills(a.form, candidates, unlocked);
    await prisma.$transaction(async (tx) => {
      await tx.grammarAttempt.create({
        data: {
          userId: learner.userId,
          skillKey: a.skillKey,
          taskType: "lemma",
          vocabId: result.expected[0] ?? null,
          features: { form: plain(a.form), candidates: a.candidates, lemma: a.lemma, meaning: a.meaning },
          correct: result.correct,
        },
      });
      await recordGrammarProgress(tx, { userId: learner.userId, skills, mode: "erkennen", correct: result.correct, now: new Date() });
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}
