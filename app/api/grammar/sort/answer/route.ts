import { prisma } from "@/lib/prisma";
import { badRequest, parseBody, serverError } from "@/lib/api";
import { LESSON_NOT_RELEASED_MESSAGE, resolveLearner } from "@/lib/learner";
import { GRAMMAR_LOCKED_MESSAGE, WORD_NOT_USABLE_MESSAGE, loadUnlocked, loadWords, parseSortAnswer } from "@/lib/latin/grammar-api";
import { featuresFor } from "@/lib/latin/skills";
import { recordGrammarProgress } from "@/lib/latin/progress";
import { checkSort, gradeSort, sortSkills, type SortCheckTile, type SortTile } from "@/lib/latin/tasks";
import type { FeatureKey } from "@/lib/latin/forms";
import { NextRequest, NextResponse } from "next/server";

const NO_FEATURES: ReadonlySet<FeatureKey> = new Set();

/**
 * Bewertet eine Einordnen-Aufgabe (ALE-104) zustandslos: Wörter frisch aus den sichtbaren Latein-Lektionen laden und
 * klassifizieren, Freischaltung neu ermitteln. Ein übbares Wort ist eine Form-Kachel, ein Wort der Wortart „sonstige“
 * eine Falle. Die Antwort landet in GrammarAttempt (Lernserie) und im Lernstand der Fertigkeiten der Formen, Modus
 * „erkennen“: falsch für Fertigkeiten mit einer falsch gelegten Kachel, sonst richtig.
 */
export async function POST(req: NextRequest) {
  const body = await parseBody(req);
  if (body instanceof NextResponse) return body;
  const parsed = parseSortAnswer(body);
  if (!parsed.ok) return badRequest(parsed.error);
  const a = parsed.value;

  try {
    const learner = await resolveLearner(req.headers);
    if (learner instanceof NextResponse) return learner;

    const loaded = await loadWords(learner, a.items.map((i) => i.vocabId));
    if (!loaded.found) return NextResponse.json({ error: "Not found", details: LESSON_NOT_RELEASED_MESSAGE }, { status: 404 });
    const checkTiles: SortCheckTile[] = [];
    for (const item of a.items) {
      const word = loaded.words.get(item.vocabId)!;
      // übbares Wort → Form; sonstige Wortart → Falle; sonst (unsicher, ausgeschlossen) wird es gerade nicht geübt
      if (!word.lexeme && word.wordType !== "other") return NextResponse.json({ error: "Conflict", details: WORD_NOT_USABLE_MESSAGE }, { status: 409 });
      checkTiles.push({ lex: word.lexeme, term: word.term, form: item.form, cell: item.cell });
    }

    const unlocked = await loadUnlocked(learner);
    const check = checkSort(a.skillKey, checkTiles, unlocked);
    if (!check.ok) return check.status === 409 ? NextResponse.json({ error: "Conflict", details: GRAMMAR_LOCKED_MESSAGE }, { status: 409 }) : badRequest(check.error);

    const tiles: SortTile[] = a.items.map((item, i) => {
      const lex = checkTiles[i].lex;
      return { vocabId: item.vocabId, lex, form: item.form, cell: item.cell, known: lex ? featuresFor(lex, unlocked) : NO_FEATURES };
    });
    const result = gradeSort(tiles);
    const { right, wrong } = sortSkills(tiles, result, unlocked);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.grammarAttempt.create({
        data: {
          userId: learner.userId,
          skillKey: a.skillKey,
          taskType: "sort",
          vocabId: null,
          // Formen ohne Längenzeichen statt der Schreibweise des Clients
          features: { items: result.items.map((r, i) => ({ vocabId: r.vocabId, form: r.form, cell: a.items[i].cell })) },
          correct: result.correct,
        },
      });
      await recordGrammarProgress(tx, { userId: learner.userId, skills: wrong, mode: "erkennen", correct: false, now });
      await recordGrammarProgress(tx, { userId: learner.userId, skills: right, mode: "erkennen", correct: true, now });
    });
    return NextResponse.json(result);
  } catch (error) {
    return serverError(error);
  }
}
