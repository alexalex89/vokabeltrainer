import { prisma } from "@/lib/prisma";
import { visibleLessonWhere, type Learner } from "@/lib/learner";
import { syncLexemes, toLexeme } from "@/lib/latin/lexemes";
import { unlockedFrom } from "@/lib/latin/skills";
import { generateText, promptWords } from "@/lib/latin/text-ai";
import { TEXT_STATUSES, checkText, learnerView, parseLessonIds, parseTextContent, type Book, type BookWord, type LearnerText, type TextCheck, type TextContent, type TextStatus } from "@/lib/latin/texts";
import { splitMeanings } from "@/lib/vocab-input";

/**
 * Datenzugriff für die KI-Lateintexte (ALE-105); die Route-Dateien unter app/api/texts exportieren nur Handler.
 * Geprüft wird zustandslos gegen den aktuellen Stand des Buchs: beim Erzeugen, beim Speichern, beim Freigeben und bei
 * jeder Auslieferung an Lernende (ein später geändertes Buch blendet einen Text aus, statt ihn falsch zu zeigen).
 */

const BOOK_VOCAB_SELECT = {
  id: true,
  lessonId: true,
  term: true,
  meanings: true,
  wordType: true,
  stemForms: true,
  genitive: true,
  genus: true,
  irregular: true,
  simplePast: true,
  pastParticiple: true,
} as const;

export type LoadedBook =
  | { status: "ok"; book: Book; /** Eine gewählte Lektion hat keine Fertigkeit: Grammatik nicht eingeschränkt (Übergang, ALE-100). */ unrestricted: boolean }
  | { status: "no-textbook" }
  | { status: "not-latin" }
  | { status: "bad-lessons" };

/** Alle Vokabeln eines Latein-Buchs, frisch klassifiziert, mit der Grammatik der gewählten Lektionen. */
export async function loadBook(textbookId: string, lessonIds: readonly string[]): Promise<LoadedBook> {
  const textbook = await prisma.textbook.findUnique({
    where: { id: textbookId },
    select: { language: true, lessons: { select: { id: true, skills: { select: { skillKey: true } } } } },
  });
  if (!textbook) return { status: "no-textbook" };
  if (textbook.language !== "latein") return { status: "not-latin" };
  const selected = textbook.lessons.filter((l) => lessonIds.includes(l.id));
  if (!lessonIds.length || selected.length !== lessonIds.length) return { status: "bad-lessons" };
  const unlocked = unlockedFrom(selected.map((l) => ({ skills: l.skills.map((s) => s.skillKey) })));

  const vocabs = await prisma.vocab.findMany({ where: { lesson: { textbookId } }, select: BOOK_VOCAB_SELECT, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const states = await syncLexemes(vocabs.filter((v) => v.wordType === "verb" || v.wordType === "noun"));
  const words = new Map<string, BookWord>();
  for (const v of vocabs) {
    const state = states.get(v.id);
    const { id, ...rest } = v;
    words.set(id, { ...rest, vocabId: id, meanings: splitMeanings(v.meanings), lexeme: toLexeme(v, state), reason: state?.reason ?? null });
  }
  return { status: "ok", book: { words, selectedLessonIds: new Set(lessonIds), unlocked }, unrestricted: unlocked.all };
}

export const LOAD_ERRORS: Record<Exclude<LoadedBook["status"], "ok">, string> = {
  "no-textbook": "Das Buch gibt es nicht (mehr).",
  "not-latin": "Texte gibt es nur für Latein-Bücher.",
  "bad-lessons": "Mindestens eine Lektion wählen; alle Lektionen müssen zum Buch gehören.",
};

function lessonIdsOf(v: unknown): string[] {
  const parsed = parseLessonIds(v);
  return parsed.ok ? parsed.value : [];
}

function contentOf(row: { title: string; translation: string; sentences: unknown }): TextContent | null {
  const parsed = parseTextContent({ title: row.title, translation: row.translation, sentences: row.sentences });
  return parsed.ok ? parsed.value : null;
}

/** Bücher je Anfrage nur einmal laden. */
function bookCache() {
  const cache = new Map<string, Promise<LoadedBook>>();
  return (textbookId: string, lessonIds: readonly string[]) => {
    const key = `${textbookId}|${[...lessonIds].sort().join(",")}`;
    if (!cache.has(key)) cache.set(key, loadBook(textbookId, lessonIds));
    return cache.get(key)!;
  };
}

/**
 * Freigegebene Texte für einen Benutzer: nur, wenn alle gewählten Lektionen für ihn sichtbar sind (eine gelöschte Lektion
 * gilt als nicht sichtbar) und der Text gegen den aktuellen Stand fehlerfrei ist. Ohne Bestimmungen und Rollen.
 */
export async function learnerTexts(learner: Learner): Promise<LearnerText[]> {
  const rows = await prisma.latinText.findMany({ where: { status: "released" }, orderBy: [{ createdAt: "desc" }] });
  if (!rows.length) return [];
  const allIds = [...new Set(rows.flatMap((r) => lessonIdsOf(r.lessonIds)))];
  const visible = await prisma.lesson.findMany({ where: { ...visibleLessonWhere(learner), id: { in: allIds } }, select: { id: true } });
  const visibleIds = new Set(visible.map((l) => l.id));
  const load = bookCache();
  const out: LearnerText[] = [];
  for (const row of rows) {
    const ids = lessonIdsOf(row.lessonIds);
    if (!ids.length || !ids.every((id) => visibleIds.has(id))) continue;
    const content = contentOf(row);
    const loaded = await load(row.textbookId, ids);
    if (!content || loaded.status !== "ok") continue;
    const check = checkText(content, loaded.book);
    if (check.ok) out.push(learnerView(row.id, content, check));
  }
  return out;
}

export interface AdminText {
  id: string;
  textbookId: string;
  lessonIds: string[];
  status: TextStatus;
  model: string;
  createdAt: Date;
  content: TextContent | null;
  check: TextCheck;
  unrestricted: boolean;
}

const failed = (message: string): TextCheck => ({ ok: false, issues: [{ sentence: 0, word: null, message }], footnotes: [], footnoteOf: [] });

/** Alle Texte (Entwürfe und freigegebene) mit frischer Prüfung, neueste zuerst; optional nur eines Buchs. */
export async function adminTexts(textbookId: string | null): Promise<AdminText[]> {
  const rows = await prisma.latinText.findMany({ where: textbookId ? { textbookId } : {}, orderBy: [{ createdAt: "desc" }] });
  const load = bookCache();
  const out: AdminText[] = [];
  for (const row of rows) {
    const lessonIds = lessonIdsOf(row.lessonIds);
    const content = contentOf(row);
    const loaded = await load(row.textbookId, lessonIds);
    const check = !content ? failed("Gespeicherter Text ist beschädigt.") : loaded.status !== "ok" ? failed(LOAD_ERRORS[loaded.status]) : checkText(content, loaded.book);
    out.push({
      id: row.id,
      textbookId: row.textbookId,
      lessonIds,
      status: row.status === "released" ? "released" : "draft",
      model: row.model,
      createdAt: row.createdAt,
      content,
      check,
      unrestricted: loaded.status === "ok" && loaded.unrestricted,
    });
  }
  return out;
}

export interface TextSource {
  textbookId: string;
  lessonIds: string[];
}

/** `{ textbookId, lessonIds }` aus einem Body. */
export function parseSource(body: unknown): { ok: true; value: TextSource } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.textbookId !== "string" || !b.textbookId) return { ok: false, error: "textbookId is required" };
  const lessonIds = parseLessonIds(b.lessonIds);
  if (!lessonIds.ok) return lessonIds;
  return { ok: true, value: { textbookId: b.textbookId, lessonIds: lessonIds.value } };
}

export interface SaveTextBody extends TextSource {
  content: TextContent;
  status: TextStatus;
  model: string;
}

const isStatus = (v: unknown): v is TextStatus => typeof v === "string" && (TEXT_STATUSES as readonly string[]).includes(v);

/** Body von POST /api/texts/manage: `{ textbookId, lessonIds, title, sentences, translation, status, model? }`. */
export function parseSaveText(body: unknown): { ok: true; value: SaveTextBody } | { ok: false; error: string } {
  const source = parseSource(body);
  if (!source.ok) return source;
  const content = parseTextContent(body);
  if (!content.ok) return content;
  const b = body as Record<string, unknown>;
  if (!isStatus(b.status)) return { ok: false, error: `status must be one of: ${TEXT_STATUSES.join(", ")}` };
  if (b.model !== undefined && (typeof b.model !== "string" || b.model.length > 100)) return { ok: false, error: "model must be a string (max 100)" };
  return { ok: true, value: { ...source.value, content: content.value, status: b.status, model: (b.model as string | undefined) ?? "" } };
}

export function parseStatus(body: unknown): TextStatus | null {
  const s = typeof body === "object" && body !== null ? (body as Record<string, unknown>).status : undefined;
  return isStatus(s) ? s : null;
}

export type GenerateResult = { status: "ok"; content: TextContent; check: TextCheck; model: string; unrestricted: boolean } | { status: "load-error"; error: string };

/** Erzeugt einen Text mit der KI und prüft ihn; gespeichert wird nichts. */
export async function generateCheckedText(source: TextSource): Promise<GenerateResult> {
  const loaded = await loadBook(source.textbookId, source.lessonIds);
  if (loaded.status !== "ok") return { status: "load-error", error: LOAD_ERRORS[loaded.status] };
  const { content, model } = await generateText({ words: promptWords(loaded.book), apiKey: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL });
  return { status: "ok", content, check: checkText(content, loaded.book), model, unrestricted: loaded.unrestricted };
}

export type SaveResult = { status: "ok"; id: string; check: TextCheck } | { status: "load-error"; error: string } | { status: "has-errors"; check: TextCheck };

/** Speichert einen Text als Entwurf oder freigegeben; freigeben nur ohne Prüffehler. */
export async function saveText(body: SaveTextBody): Promise<SaveResult> {
  const loaded = await loadBook(body.textbookId, body.lessonIds);
  if (loaded.status !== "ok") return { status: "load-error", error: LOAD_ERRORS[loaded.status] };
  const check = checkText(body.content, loaded.book);
  if (body.status === "released" && !check.ok) return { status: "has-errors", check };
  const row = await prisma.latinText.create({
    data: {
      textbookId: body.textbookId,
      lessonIds: body.lessonIds,
      title: body.content.title,
      sentences: body.content.sentences as unknown as object[],
      translation: body.content.translation,
      status: body.status,
      model: body.model,
    },
    select: { id: true },
  });
  return { status: "ok", id: row.id, check };
}

export type StatusResult = { status: "ok"; check: TextCheck } | { status: "not-found" } | { status: "has-errors"; check: TextCheck };

/** Freigeben (mit Neuprüfung) oder zurück zum Entwurf. */
export async function setTextStatus(id: string, status: TextStatus): Promise<StatusResult> {
  const row = await prisma.latinText.findUnique({ where: { id } });
  if (!row) return { status: "not-found" };
  const content = contentOf(row);
  const loaded = await loadBook(row.textbookId, lessonIdsOf(row.lessonIds));
  const check = !content ? failed("Gespeicherter Text ist beschädigt.") : loaded.status !== "ok" ? failed(LOAD_ERRORS[loaded.status]) : checkText(content, loaded.book);
  if (status === "released" && !check.ok) return { status: "has-errors", check };
  await prisma.latinText.update({ where: { id }, data: { status } });
  return { status: "ok", check };
}
