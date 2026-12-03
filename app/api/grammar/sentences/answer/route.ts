import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, serverError } from "@/lib/api";
import { LESSON_NOT_RELEASED_MESSAGE, resolveLearner } from "@/lib/learner";
import { GRAMMAR_LOCKED_MESSAGE, WORD_NOT_USABLE_MESSAGE, loadLexemes, loadUnlocked, parseSentenceAnswer } from "@/lib/latin/grammar-api";
import { EXERCISE_SKILL, checkSentence, gradeSentence, sentenceSkills, type Token } from "@/lib/latin/sentences";
import { recordGrammarProgress } from "@/lib/latin/progress";
import { NextRequest, NextResponse } from "next/server";

/**
 * Bewertet eine Satzaufgabe (ALE-103) zustandslos: Die Wörter werden frisch geladen (nur sichtbare Latein-Lektionen) und
 * klassifiziert, Freischaltung und Zerlegung neu ermittelt. Jede Antwort landet in GrammarAttempt (Lernserie) und im
 * Lernstand der getroffenen Satz-Fertigkeiten im Modus „erkennen“.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseSentenceAnswer(body);
  if (!parsed.ok) return badRequest(parsed.error);
  const a = parsed.value;

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;

    const loaded = await loadLexemes(learner, a.words.map((w) => w.vocabId));
    if (!loaded.found) return NextResponse.json({ error: "Not found", details: LESSON_NOT_RELEASED_MESSAGE }, { status: 404 });
    const tokens: Token[] = [];
    for (const w of a.words) {
      const lex = loaded.lexemes.get(w.vocabId);
      if (!lex) return NextResponse.json({ error: "Conflict", details: WORD_NOT_USABLE_MESSAGE }, { status: 409 });
      tokens.push({ lex, form: w.form });
    }

    const unlocked = await loadUnlocked(learner);
    const check = checkSentence(a.exercise, tokens, unlocked);
    if (!check.ok) return check.status === 409 ? NextResponse.json({ error: "Conflict", details: GRAMMAR_LOCKED_MESSAGE }, { status: 409 }) : badRequest(check.error);

    const result = gradeSentence(a.answer, tokens, check.parse);
    await prisma.$transaction(async (tx) => {
      await tx.grammarAttempt.create({
        data: {
          userId: learner.userId,
          skillKey: EXERCISE_SKILL[a.exercise],
          taskType: `sentence-${a.exercise}`,
          vocabId: null,
          // erzeugte Formen statt der Schreibweise des Clients
          features: { words: a.words.map((w, i) => ({ vocabId: w.vocabId, form: result.words[i].form })), answer: a.answer },
          correct: result.correct,
        },
      });
      await recordGrammarProgress(tx, { userId: learner.userId, skills: sentenceSkills(a.exercise, check.parse), mode: "erkennen", correct: result.correct, now: new Date() });
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}
