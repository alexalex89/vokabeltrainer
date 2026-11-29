import { requiredFields, type VocabForGrading } from "@/lib/grading";
import { splitMeanings } from "@/lib/vocab-input";
import type { FieldName, Language } from "@/lib/types";

/** Was der Client für eine Abfrage braucht – bewusst ohne Lösungen. */
export interface PracticeCard {
  id: string;
  prompt: string;
  wordType: string;
  lessonName: string;
  fields: FieldName[];
}

export interface VocabRow {
  id: string;
  term: string;
  meanings: unknown;
  wordType: string;
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
  example: string | null;
  box: number;
  lastAskedAt: Date | null;
  lessonId: string;
  lesson?: { name: string };
}

export function forGrading(v: VocabRow): VocabForGrading {
  return { ...v, meanings: splitMeanings(v.meanings) };
}

export function toCard(v: VocabRow, language: Language): PracticeCard {
  const g = forGrading(v);
  return {
    id: v.id,
    prompt: language === "latein" ? v.term : g.meanings.join(", "),
    wordType: v.wordType,
    lessonName: v.lesson?.name ?? "",
    fields: requiredFields(g, language),
  };
}

export function solution(v: VocabRow) {
  return {
    term: v.term,
    meanings: splitMeanings(v.meanings),
    stemForms: v.stemForms,
    genitive: v.genitive,
    genus: v.genus,
    simplePast: v.simplePast,
    pastParticiple: v.pastParticiple,
    example: v.example,
  };
}
