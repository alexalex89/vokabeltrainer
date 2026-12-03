import { ALL_FEATURES, analyze, describe, formOf, isNounKey, isVerbParadigm, type FeatureKey, type Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, featuresFor, leitnerSkillUnlocked, type SentenceSkillKey, type Unlocked } from "@/lib/latin/skills";
import { ROUND_SIZE, knownKeys, pick, type Rng, type TaskEntry, type TaskWord } from "@/lib/latin/tasks";

/**
 * Satzlehre mit Mustersätzen (ALE-103): kurze Sätze aus Subjekt, Prädikat und höchstens je einem Akkusativ- und
 * Dativ-Objekt, gebaut aus den übbaren Wörtern der freigegebenen Lektionen mit den Formen des Generators.
 *
 * Die Sätze haben keinen inhaltlichen Anspruch: Ob ein Verb ein Objekt nimmt, steht nicht in den Vokabeldaten. Die
 * Übungen fragen nur, was die Formen im Satz sind, und zeigen keine Übersetzung. Grammatisch ist jeder Satz korrekt:
 * Subjekt im Nominativ, Prädikat in der 3. Person mit dem Numerus des Subjekts, Objekte im Akkusativ bzw. Dativ,
 * esse nur ohne Objekt, posse nie (es bräuchte einen Infinitiv).
 *
 * Jeder Satz hat ein ausdrückliches Subjekt (im Lateinischen kann es fehlen; das sagt die Übung dem Lernenden).
 * Eindeutig: `parseSentence` zählt alle Zerlegungen mit den Bestimmungen, die der Lernende kennt. Erzeugt und bewertet
 * werden nur Sätze mit genau einer Zerlegung. Generator und Bewertung nutzen dieselbe Zerlegung.
 */

export const SENTENCE_EXERCISES = ["praedikat", "akkusativ", "dativ", "satzglieder"] as const;
export type SentenceExercise = (typeof SENTENCE_EXERCISES)[number];

export const SENTENCE_EXERCISE_LABELS: Record<SentenceExercise, string> = {
  praedikat: "Prädikat und Numerus",
  akkusativ: "Akkusative markieren",
  dativ: "Dative markieren",
  satzglieder: "Satzglieder zuordnen",
};

/** Fertigkeit, unter der die Übung in GrammarAttempt.skillKey landet und deren Freischaltung sie braucht. */
export const EXERCISE_SKILL: Record<SentenceExercise, SentenceSkillKey> = {
  praedikat: "satz.subjekt-praedikat",
  akkusativ: "satz.akk-objekt",
  dativ: "satz.dat-objekt",
  satzglieder: "satz.subjekt-praedikat",
};

export const ROLES = ["subjekt", "praedikat", "akk-objekt", "dat-objekt"] as const;
export type Role = (typeof ROLES)[number];
type ObjectRole = Extract<Role, "akk-objekt" | "dat-objekt">;
const OBJECT_ROLES: readonly ObjectRole[] = ["akk-objekt", "dat-objekt"];

export const ROLE_LABELS: Record<Role, string> = {
  subjekt: "Subjekt",
  praedikat: "Prädikat",
  "akk-objekt": "Akkusativ-Objekt",
  "dat-objekt": "Dativ-Objekt",
};

/** Kurz für die Chips, damit zwei nebeneinander auch auf schmalen Handys passen. */
export const ROLE_SHORT_LABELS: Record<Role, string> = {
  subjekt: "Subjekt",
  praedikat: "Prädikat",
  "akk-objekt": "Akk.-Obj.",
  "dat-objekt": "Dat.-Obj.",
};

const OBJECT_SKILL: Record<ObjectRole, SentenceSkillKey> = { "akk-objekt": "satz.akk-objekt", "dat-objekt": "satz.dat-objekt" };
const CASE_ROLE: Record<string, Role> = { nom: "subjekt", akk: "akk-objekt", dat: "dat-objekt" };

export const NUMBERS = ["sg", "pl"] as const;
export type Numerus = (typeof NUMBERS)[number];

export const MIN_WORDS = 2;
export const MAX_WORDS = 4;

export function isSentenceExercise(v: unknown): v is SentenceExercise {
  return typeof v === "string" && (SENTENCE_EXERCISES as readonly string[]).includes(v);
}

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

export function isExerciseAvailable(exercise: SentenceExercise, unlocked: Unlocked): boolean {
  return leitnerSkillUnlocked(EXERCISE_SKILL[exercise], unlocked);
}

export function availableExercises(unlocked: Unlocked): SentenceExercise[] {
  return SENTENCE_EXERCISES.filter((e) => isExerciseAvailable(e, unlocked));
}

/** Rollen, die im Satz vorkommen dürfen: Subjekt und Prädikat immer, Objekte nur mit freier Satz-Fertigkeit. */
export function rolesFor(unlocked: Unlocked): Role[] {
  return ROLES.filter((r) => r === "subjekt" || r === "praedikat" || leitnerSkillUnlocked(OBJECT_SKILL[r as ObjectRole], unlocked));
}

export interface Token {
  lex: Lexeme;
  form: string;
}

export interface Reading {
  role: Role;
  key: FeatureKey;
}

const numerusOf = (key: FeatureKey): Numerus => (key.endsWith("pl") ? "pl" : "sg");

/** Mögliche Lesarten eines Wortes im Satz, nur mit den Bestimmungen, die der Lernende kennt. */
function readings(token: Token, unlocked: Unlocked): Reading[] {
  const { lex, form } = token;
  const keys = analyze(form, [lex], featuresFor(lex, unlocked)).map((a) => a.key);
  if (isVerbParadigm(lex.paradigm)) return keys.filter((k) => k === "3sg" || k === "3pl").map((key) => ({ role: "praedikat", key }));
  return keys.filter(isNounKey).map((key) => ({ role: CASE_ROLE[key.split(".")[0]], key }));
}

function isValid(tokens: readonly Token[], parse: readonly Reading[]): boolean {
  const count = (r: Role) => parse.filter((p) => p.role === r).length;
  if (count("praedikat") !== 1 || count("subjekt") !== 1 || count("akk-objekt") > 1 || count("dat-objekt") > 1) return false;
  const verbAt = parse.findIndex((p) => p.role === "praedikat");
  const verb = tokens[verbAt].lex;
  if (verb.paradigm === "posse") return false;
  if (verb.paradigm === "esse" && parse.some((p) => OBJECT_ROLES.includes(p.role as ObjectRole))) return false;
  const subject = parse.find((p) => p.role === "subjekt")!;
  return numerusOf(subject.key) === numerusOf(parse[verbAt].key);
}

/** Alle grammatisch gültigen Zerlegungen (Lesart je Wort, in Satzreihenfolge). */
export function parseSentence(tokens: readonly Token[], unlocked: Unlocked): Reading[][] {
  let parses: Reading[][] = [[]];
  for (const token of tokens) {
    const options = readings(token, unlocked);
    parses = parses.flatMap((p) => options.map((o) => [...p, o]));
  }
  return parses.filter((p) => isValid(tokens, p));
}

export interface SentenceWord extends TaskWord {
  form: string;
}

/** Eine Satzaufgabe; ohne Lösung (keine Bestimmungen, keine Rollen), bewertet wird neu auf dem Server. */
export interface SentenceTask {
  id: string;
  type: "sentence";
  exercise: SentenceExercise;
  skillKey: SentenceSkillKey;
  words: SentenceWord[];
  /** Satzglieder: die Rollen, die zur Wahl stehen (nur freie). */
  roles: Role[];
}

const shuffle = <T>(items: readonly T[], rng: Rng): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const ATTEMPTS = 30;

interface Built {
  entries: TaskEntry[];
  keys: FeatureKey[];
}

/** Objekte des Satzes: das Pflicht-Objekt der Übung (seine Fertigkeit ist frei), die übrigen freien Objekte je zur Hälfte. */
function objectsFor(exercise: SentenceExercise, unlocked: Unlocked, rng: Rng): ObjectRole[] {
  const required: ObjectRole | null = exercise === "akkusativ" ? "akk-objekt" : exercise === "dativ" ? "dat-objekt" : null;
  return OBJECT_ROLES.filter((r) => rolesFor(unlocked).includes(r) && (r === required || rng() < 0.5));
}

function tryBuild(exercise: SentenceExercise, entries: readonly TaskEntry[], unlocked: Unlocked, rng: Rng): Built | null {
  const objects = objectsFor(exercise, unlocked, rng);
  const known = (e: TaskEntry) => knownKeys(e.lexeme, unlocked);

  const verbs = entries.filter((e) => {
    const p = e.lexeme.paradigm;
    if (!isVerbParadigm(p) || p === "posse" || (p === "esse" && objects.length)) return false;
    return known(e).some((k) => k === "3sg" || k === "3pl");
  });
  const nouns = entries.filter((e) => !isVerbParadigm(e.lexeme.paradigm));
  const withCase = (c: string, exclude: readonly string[]) => nouns.filter((e) => !exclude.includes(e.word.vocabId) && known(e).some((k) => k.startsWith(`${c}.`)));
  if (!verbs.length) return null;

  const verb = pick(verbs, rng);
  const verbNumbers = known(verb).filter((k) => k === "3sg" || k === "3pl").map(numerusOf);
  const subjects = withCase("nom", []).filter((e) => known(e).some((k) => k.startsWith("nom.") && verbNumbers.includes(numerusOf(k))));
  if (!subjects.length) return null;
  const subject = pick(subjects, rng);
  const subjectKey = pick(known(subject).filter((k) => k.startsWith("nom.") && verbNumbers.includes(numerusOf(k))), rng);
  const verbKey: FeatureKey = numerusOf(subjectKey) === "sg" ? "3sg" : "3pl";

  const chosen: Built = { entries: [subject, verb], keys: [subjectKey, verbKey] };
  for (const role of objects) {
    const c = role === "akk-objekt" ? "akk" : "dat";
    const candidates = withCase(c, chosen.entries.map((e) => e.word.vocabId));
    if (!candidates.length) return null;
    const obj = pick(candidates, rng);
    chosen.entries.push(obj);
    chosen.keys.push(pick(known(obj).filter((k) => k.startsWith(`${c}.`)), rng));
  }
  return chosen;
}

/**
 * Ein eindeutiger Satz für die Übung oder null, wenn mit diesen Wörtern und dieser Freischaltung keiner entsteht.
 * Wortstellung zufällig (im Lateinischen ist jede Stellung zulässig).
 */
export function buildSentence(exercise: SentenceExercise, entries: readonly TaskEntry[], unlocked: Unlocked, rng: Rng = Math.random): SentenceWord[] | null {
  if (!isExerciseAvailable(exercise, unlocked)) return null;
  for (let i = 0; i < ATTEMPTS; i++) {
    const built = tryBuild(exercise, entries, unlocked, rng);
    if (!built) continue;
    const order = shuffle(
      built.entries.map((e, j) => ({ e, form: formOf(e.lexeme, built.keys[j])! })),
      rng,
    );
    if (parseSentence(order.map(({ e, form }) => ({ lex: e.lexeme, form })), unlocked).length !== 1) continue;
    return order.map(({ e, form }) => ({ ...e.word, form }));
  }
  return null;
}

export function sentenceTask(id: string, exercise: SentenceExercise, words: SentenceWord[], unlocked: Unlocked): SentenceTask {
  return { id, type: "sentence", exercise, skillKey: EXERCISE_SKILL[exercise], words, roles: rolesFor(unlocked) };
}

/** Eine Runde Satzaufgaben einer Übung; leer, wenn gesperrt oder kein Satz entsteht. */
export function buildSentenceTasks(exercise: SentenceExercise, entries: readonly TaskEntry[], unlocked: Unlocked, rng: Rng = Math.random, count = ROUND_SIZE): SentenceTask[] {
  const tasks: SentenceTask[] = [];
  for (let i = 0; tasks.length < count && i < count * 3; i++) {
    const words = buildSentence(exercise, entries, unlocked, rng);
    if (!words) break;
    tasks.push(sentenceTask(String(tasks.length + 1), exercise, words, unlocked));
  }
  return tasks;
}

export type SentenceCheck =
  | { ok: true; parse: Reading[] }
  /** 400: keine Form des Wortes, kein gültiger Satz oder passt nicht zur Übung. */
  | { ok: false; status: 400; error: string }
  /** 409: Freischaltung geändert (Form, Übung oder Objektrolle gesperrt, Satz jetzt mehrdeutig). */
  | { ok: false; status: 409; error: string };

/** Prüft einen vom Client zurückgeschickten Satz gegen Wörter und Freischaltung; liefert die eine Zerlegung. */
export function checkSentence(exercise: SentenceExercise, tokens: readonly Token[], unlocked: Unlocked): SentenceCheck {
  if (tokens.some((t) => analyze(t.form, [t.lex], ALL_FEATURES).length === 0)) return { ok: false, status: 400, error: "form does not fit the word" };
  if (!isExerciseAvailable(exercise, unlocked)) return { ok: false, status: 409, error: "exercise locked" };
  if (tokens.some((t) => analyze(t.form, [t.lex], featuresFor(t.lex, unlocked)).length === 0)) return { ok: false, status: 409, error: "form locked" };
  const all = parseSentence(tokens, ALL_UNLOCKED);
  const parses = parseSentence(tokens, unlocked);
  if (!parses.length) return all.length ? { ok: false, status: 409, error: "sentence locked" } : { ok: false, status: 400, error: "not a valid sentence" };
  if (parses.length > 1) return { ok: false, status: 409, error: "sentence ambiguous" };
  const parse = parses[0];
  const free = rolesFor(unlocked);
  if (parse.some((p) => !free.includes(p.role))) return { ok: false, status: 409, error: "role locked" };
  if (exercise === "akkusativ" && !parse.some((p) => p.role === "akk-objekt")) return { ok: false, status: 400, error: "sentence has no accusative object" };
  if (exercise === "dativ" && !parse.some((p) => p.role === "dat-objekt")) return { ok: false, status: 400, error: "sentence has no dative object" };
  return { ok: true, parse };
}

export type SentenceAnswer =
  | { exercise: "praedikat"; index: number; numerus: Numerus }
  | { exercise: "akkusativ" | "dativ"; indices: number[] }
  | { exercise: "satzglieder"; roles: Role[] };

/** Fertigkeiten, die die Antwort trifft: die der Übung, bei Satzglieder dazu die der vorkommenden Objekte. */
export function sentenceSkills(exercise: SentenceExercise, parse: readonly Reading[]): SentenceSkillKey[] {
  const skills = new Set<SentenceSkillKey>([EXERCISE_SKILL[exercise]]);
  if (exercise === "satzglieder") for (const p of parse) if (p.role === "akk-objekt" || p.role === "dat-objekt") skills.add(OBJECT_SKILL[p.role]);
  return [...skills];
}

export interface SentenceWordResult {
  form: string;
  role: Role;
  /** z. B. "Nom. Pl." bzw. "3. Pers. Pl." */
  analysis: string;
}

export interface SentenceOutcome {
  correct: boolean;
  /** Je Wort Rolle und Bestimmung (in Satzreihenfolge). */
  words: SentenceWordResult[];
  solution: string;
}

const quote = (s: string) => `„${s}“`;

/** Bewertet eine Antwort zur geprüften Zerlegung. */
export function gradeSentence(answer: SentenceAnswer, tokens: readonly Token[], parse: readonly Reading[]): SentenceOutcome {
  // die erzeugte Form, nicht die Schreibweise des Clients (Groß-/Kleinschreibung, Längenzeichen)
  const words = tokens.map((t, i) => ({ form: formOf(t.lex, parse[i].key)!, role: parse[i].role, analysis: describe(parse[i].key) }));
  const verbAt = parse.findIndex((p) => p.role === "praedikat");
  const subjectAt = parse.findIndex((p) => p.role === "subjekt");
  const numerus = numerusOf(parse[verbAt].key);
  let correct: boolean;
  let solution: string;
  switch (answer.exercise) {
    case "praedikat":
      correct = answer.index === verbAt && answer.numerus === numerus;
      solution = `Prädikat: ${quote(words[verbAt].form)} (${numerus === "sg" ? "Singular" : "Plural"}) – wie das Subjekt ${quote(words[subjectAt].form)} (${describe(parse[subjectAt].key)}).`;
      break;
    case "akkusativ":
    case "dativ": {
      const role: Role = answer.exercise === "akkusativ" ? "akk-objekt" : "dat-objekt";
      const expected = parse.flatMap((p, i) => (p.role === role ? [i] : []));
      const given = new Set(answer.indices);
      correct = given.size === expected.length && expected.every((i) => given.has(i));
      solution = `${answer.exercise === "akkusativ" ? "Akkusativ" : "Dativ"}: ${expected.map((i) => `${quote(words[i].form)} (${describe(parse[i].key)})`).join(", ")}.`;
      break;
    }
    case "satzglieder":
      correct = answer.roles.length === parse.length && parse.every((p, i) => answer.roles[i] === p.role);
      solution = words.map((w) => `${quote(w.form)}: ${ROLE_LABELS[w.role]}`).join(", ") + ".";
      break;
  }
  return { correct, words, solution };
}
