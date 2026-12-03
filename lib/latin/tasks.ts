import {
  NOUN_KEYS,
  VERB_KEYS,
  analyze,
  describe,
  formOf,
  formTable,
  generate,
  isNounKey,
  isVerbKey,
  isVerbParadigm,
  plain,
  type FeatureKey,
  type Lexeme,
  type NounKey,
  type TableRow,
  type VerbKey,
} from "@/lib/latin/forms";

/**
 * Übungen des Formentrainers (ALE-99): Bestimmen per Chips, Bilden per Eingabe, Formenkette. Aufgaben werden
 * erzeugt und ohne Lösungen ausgeliefert; die Bewertung erzeugt die Formen jedes Mal neu (zustandslos).
 */

export const TOPICS = ["dativ", "esse-posse", "verben", "nom-akk", "gemischt"] as const;
export type Topic = (typeof TOPICS)[number];

export const TOPIC_LABELS: Record<Topic, string> = {
  dativ: "Dativ",
  "esse-posse": "esse/posse",
  verben: "Verbformen",
  "nom-akk": "Nominativ/Akkusativ",
  gemischt: "Alles gemischt",
};

/** Fertigkeiten als stabile Code-Konstanten; werden später vom Leitner-System übernommen, nie umbenennen. */
export const SKILLS = ["verb.praesens", "verb.esse-posse", "subst.nom-akk", "subst.dat"] as const;
export type SkillKey = (typeof SKILLS)[number];

export const TASK_TYPES = ["identify", "build", "chain"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export function isTopic(v: unknown): v is Topic {
  return typeof v === "string" && (TOPICS as readonly string[]).includes(v);
}

export function isSkill(v: unknown): v is SkillKey {
  return typeof v === "string" && (SKILLS as readonly string[]).includes(v);
}

export function isTaskType(v: unknown): v is TaskType {
  return typeof v === "string" && (TASK_TYPES as readonly string[]).includes(v);
}

const TOPIC_SKILL: Record<Exclude<Topic, "gemischt">, SkillKey> = {
  dativ: "subst.dat",
  "esse-posse": "verb.esse-posse",
  verben: "verb.praesens",
  "nom-akk": "subst.nom-akk",
};

/** Passt die Fertigkeit zum Wort? (verb.praesens nur regelmäßige Verben, esse/posse nur diese, subst.* nur Substantive) */
export function skillFits(skill: SkillKey, lex: Lexeme): boolean {
  if (skill === "verb.esse-posse") return lex.paradigm === "esse" || lex.paradigm === "posse";
  if (skill === "verb.praesens") return isVerbParadigm(lex.paradigm) && lex.paradigm !== "esse" && lex.paradigm !== "posse";
  return !isVerbParadigm(lex.paradigm);
}

/** Merkmale, die es für das Wort gibt (Pluralwörter ohne Sg.). */
export function validKeys(lex: Lexeme): FeatureKey[] {
  return generate(lex).map((f) => f.key);
}

export interface TaskWord {
  vocabId: string;
  term: string;
  meanings: string[];
}

interface TaskBase {
  id: string;
  vocabId: string;
  skillKey: SkillKey;
  word: TaskWord;
}

/** Bestimmen: alle passenden Chips antippen. `key` ist das Merkmal, aus dem die Form erzeugt wurde. */
export interface IdentifyTask extends TaskBase {
  type: "identify";
  form: string;
  key: FeatureKey;
  chips: readonly FeatureKey[];
}

export interface BuildTask extends TaskBase {
  type: "build";
  key: FeatureKey;
  label: string;
}

export interface ChainStep {
  key: FeatureKey;
  /** Änderung gegenüber dem vorigen Schritt, z. B. "Pl." oder "Akk." */
  change: string;
}

/** Formenkette: von `start` aus Schritt für Schritt umformen; jeder Schritt wird einzeln geprüft. */
export interface ChainTask extends TaskBase {
  type: "chain";
  start: string;
  startKey: FeatureKey;
  steps: ChainStep[];
}

export type Task = IdentifyTask | BuildTask | ChainTask;

export interface TaskEntry {
  lexeme: Lexeme;
  word: TaskWord;
}

type Rng = () => number;
const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length) % items.length];

function entriesFor(topic: Exclude<Topic, "gemischt">, entries: readonly TaskEntry[]): TaskEntry[] {
  return entries.filter((e) => skillFits(TOPIC_SKILL[topic], e.lexeme));
}

/** Ziel-Merkmale je Thema (Bilden, Formen beim Bestimmen). */
function topicKeys(topic: Exclude<Topic, "gemischt">, lex: Lexeme): FeatureKey[] {
  const keys = validKeys(lex);
  if (topic === "dativ") return keys.filter((k) => k.startsWith("dat."));
  if (topic === "nom-akk") return keys.filter((k) => k.startsWith("nom.") || k.startsWith("akk."));
  return keys;
}

/** Merkmale, die sich von `key` in genau einer Eigenschaft unterscheiden. */
function neighbours(key: FeatureKey, allowed: readonly FeatureKey[]): FeatureKey[] {
  const parts = (k: FeatureKey) => (isVerbKey(k) ? [k[0], k.slice(1)] : k.split("."));
  const [a, b] = parts(key);
  return allowed.filter((k) => {
    if (k === key) return false;
    const [x, y] = parts(k);
    return (x === a) !== (y === b);
  });
}

/** "Pl.", "Akk.", "2. Pers." – was sich gegenüber dem vorigen Schritt ändert. */
export function changeLabel(from: FeatureKey, to: FeatureKey): string {
  const [fromLabel, toLabel] = [describe(from).split(" "), describe(to).split(" ")];
  const number = toLabel[toLabel.length - 1];
  const rest = toLabel.slice(0, -1).join(" ");
  return fromLabel.slice(0, -1).join(" ") === rest ? number : rest;
}

const CHAIN_STEPS = 3;

function chainFor(topic: Exclude<Topic, "gemischt">, lex: Lexeme, rng: Rng): { startKey: FeatureKey; steps: ChainStep[] } | null {
  const keys = validKeys(lex);
  const allowed = topic === "nom-akk" ? keys.filter((k) => !k.startsWith("dat.")) : keys;
  const startKey = keys[0];
  const steps: ChainStep[] = [];
  let cur = startKey;
  for (let i = 0; i < CHAIN_STEPS; i++) {
    let options = neighbours(cur, allowed).filter((k) => !steps.some((s) => s.key === k));
    // Dativ-Kette: spätestens der letzte Schritt landet im Dativ
    if (topic === "dativ" && i === CHAIN_STEPS - 1 && !steps.some((s) => s.key.startsWith("dat."))) {
      const dat = options.filter((k) => k.startsWith("dat."));
      if (dat.length) options = dat;
    }
    if (!options.length) break;
    const next = pick(options, rng);
    steps.push({ key: next, change: changeLabel(cur, next) });
    cur = next;
  }
  return steps.length ? { startKey, steps } : null;
}

function makeTask(topic: Exclude<Topic, "gemischt">, entry: TaskEntry, id: string, rng: Rng): Task | null {
  const { lexeme: lex, word } = entry;
  const base = { id, vocabId: lex.vocabId, skillKey: TOPIC_SKILL[topic], word };
  const roll = rng();
  const chips: readonly FeatureKey[] = isVerbParadigm(lex.paradigm) ? VERB_KEYS : NOUN_KEYS;

  if (roll < 0.2) {
    const chain = chainFor(topic, lex, rng);
    if (chain) return { ...base, type: "chain", start: formOf(lex, chain.startKey)!, ...chain };
  }
  if (roll < 0.6) {
    // Dativ: auch Fallen (z. B. -ae als Nom. Pl.) zum Bestimmen anbieten
    const keys = topic === "dativ" && rng() < 0.4 ? validKeys(lex) : topicKeys(topic, lex);
    const key = pick(keys, rng);
    return { ...base, type: "identify", form: formOf(lex, key)!, key, chips };
  }
  const keys = topicKeys(topic, lex);
  if (!keys.length) return null;
  const key = pick(keys, rng);
  return { ...base, type: "build", key, label: describe(key) };
}

export const ROUND_SIZE = 10;

/** Eine Runde Aufgaben; bei "gemischt" kommt jede Aufgabe aus einem zufälligen Thema mit passenden Wörtern. */
export function buildTasks(topic: Topic, entries: readonly TaskEntry[], rng: Rng = Math.random, count = ROUND_SIZE): Task[] {
  const topics = (topic === "gemischt" ? (Object.keys(TOPIC_SKILL) as Exclude<Topic, "gemischt">[]) : [topic]).filter(
    (t) => entriesFor(t, entries).length > 0,
  );
  if (!topics.length) return [];
  const tasks: Task[] = [];
  for (let i = 0; tasks.length < count && i < count * 5; i++) {
    const t = pick(topics, rng);
    const task = makeTask(t, pick(entriesFor(t, entries), rng), String(tasks.length + 1), rng);
    if (task) tasks.push(task);
  }
  return tasks;
}

export interface GradeOutcome {
  correct: boolean;
  /** Bestimmen: alle richtigen Merkmale; Bilden: die richtige Form. */
  expected: string | FeatureKey[];
  /** Lesbare Lösung, z. B. "Dat. Sg. oder Nom. Pl." bzw. "dominis". */
  solution: string;
  /** Diagnose, wenn die falsche Antwort eine andere Form desselben Wortes ist. */
  diagnosis: string | null;
  table: TableRow[];
}

const or = (keys: readonly FeatureKey[]) => keys.map(describe).join(" oder ");

/** Bestimmen: richtig nur, wenn genau alle gültigen Bestimmungen angetippt sind. */
export function gradeIdentify(lex: Lexeme, key: FeatureKey, chosen: readonly string[]): GradeOutcome {
  const form = formOf(lex, key) ?? "";
  const expected = analyze(form, [lex]).map((a) => a.key);
  const given = new Set(chosen);
  const correct = given.size === expected.length && expected.every((k) => given.has(k));
  return { correct, expected, solution: `„${form}“ ist ${or(expected)}`, diagnosis: null, table: formTable(lex) };
}

/** Bilden (auch ein Schritt der Formenkette): Vergleich ohne Längenzeichen, Groß-/Kleinschreibung egal. */
export function gradeBuild(lex: Lexeme, key: FeatureKey, input: string): GradeOutcome {
  const expected = formOf(lex, key) ?? "";
  const given = plain(input);
  const correct = !!given && given === expected;
  let diagnosis: string | null = null;
  if (!correct && given) {
    const other = analyze(given, [lex]).map((a) => a.key);
    if (other.length) diagnosis = `„${given}“ ist ${or(other)} – gefragt war ${describe(key)} (${expected}).`;
  }
  return { correct, expected, solution: expected, diagnosis, table: formTable(lex) };
}

export function isFeatureKey(v: unknown): v is VerbKey | NounKey {
  return isVerbKey(v) || isNounKey(v);
}
