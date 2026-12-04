import type { Task } from "@/lib/latin/tasks";
import { NextRequest } from "next/server";

export function makeReq(url: string, opts?: RequestInit) {
  return new NextRequest(`http://localhost:3000${url}`, opts as ConstructorParameters<typeof NextRequest>[1]);
}

export function jsonReq(url: string, method: string, body: unknown, init: { headers?: Record<string, string> } = {}) {
  return makeReq(url, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...init.headers } });
}

/** Anfrage als Pangolin-Benutzer (ALE-91), optional mit Rolle. Nur Platzhalter-Namen, keine echten Benutzer. */
export function as(user: string, role?: string): { headers: Record<string, string> } {
  return { headers: { "Remote-User": user, ...(role ? { "Remote-Role": role } : {}) } };
}

export function params<T extends Record<string, string>>(p: T) {
  return { params: Promise.resolve(p) };
}

export function vocabRow(over: Record<string, unknown> = {}) {
  return {
    id: "v1",
    lessonId: "l1",
    term: "servus",
    meanings: ["Sklave", "Diener"],
    wordType: "noun",
    stemForms: null,
    genitive: "servī",
    genus: "m",
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    example: "Servus laborat.",
    box: 1,
    correctCount: 0,
    wrongCount: 0,
    lastAskedAt: null,
    position: 0,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    lesson: { name: "Lektion 1" },
    ...over,
  };
}

/** Wörter einer Formentrainer-Aufgabe (ALE-104: Einordnen und Form → Lernform haben mehrere und kein `vocabId`). */
export function taskVocabIds(t: Task): string[] {
  if (t.type === "sort") return t.items.map((i) => i.vocabId);
  if (t.type === "lemma") return t.lemmas.map((l) => l.vocabId);
  return [t.vocabId];
}
