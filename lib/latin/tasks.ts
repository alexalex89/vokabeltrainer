import {
  NOUN_KEYS,
  NOUN_PARADIGMS,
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
  type Paradigm,
  type TableRow,
  type VerbKey,
} from "@/lib/latin/forms";
import { IRREGULAR_VERB_PARADIGMS, REGULAR_VERB_PARADIGMS, featuresFor, featuresForParadigm, type Unlocked } from "@/lib/latin/skills";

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

/**
 * Themen-Schlüssel: die Fertigkeit, unter der eine Aufgabe in GrammarAttempt.skillKey landet (ALE-99). Stabil, nie
 * umbenennen; alle stehen auch im Fertigkeitenkatalog (lib/latin/skills.ts, ALE-100).
 */
export const TOPIC_SKILLS = ["verb.praesens", "verb.esse-posse", "subst.nom-akk", "subst.dat"] as const;
export type TopicSkill = (typeof TOPIC_SKILLS)[number];

export const TASK_TYPES = ["identify", "build", "chain"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export function isTopic(v: unknown): v is Topic {
  return typeof v === "string" && (TOPICS as readonly string[]).includes(v);
}

export function isTopicSkill(v: unknown): v is TopicSkill {
  return typeof v === "string" && (TOPIC_SKILLS as readonly string[]).includes(v);
}

export function isTaskType(v: unknown): v is TaskType {
  return typeof v === "string" && (TASK_TYPES as readonly string[]).includes(v);
}

type SingleTopic = Exclude<Topic, "gemischt">;

const TOPIC_SKILL: Record<SingleTopic, TopicSkill> = {
  dativ: "subst.dat",
  "esse-posse": "verb.esse-posse",
  verben: "verb.praesens",
  "nom-akk": "subst.nom-akk",
};

/** Thema zu einem Themen-Schlüssel (für die Prüfung im Answer-Endpunkt). */
export function topicOfSkill(skill: TopicSkill): SingleTopic {
  return (Object.keys(TOPIC_SKILL) as SingleTopic[]).find((t) => TOPIC_SKILL[t] === skill)!;
}

/** Merkmale, die ein Thema abfragt (Bilden, Formen beim Bestimmen). */
function topicFeature(topic: SingleTopic, k: FeatureKey): boolean {
  if (topic === "dativ") return k.startsWith("dat.");
  if (topic === "nom-akk") return k.startsWith("nom.") || k.startsWith("akk.");
  return isVerbKey(k);
}

const TOPIC_PARADIGMS: Record<SingleTopic, readonly Paradigm[]> = {
  dativ: NOUN_PARADIGMS,
  "nom-akk": NOUN_PARADIGMS,
  verben: REGULAR_VERB_PARADIGMS,
  "esse-posse": IRREGULAR_VERB_PARADIGMS,
};

const SINGLE_TOPICS = Object.keys(TOPIC_SKILL) as SingleTopic[];

/**
 * Thema verfügbar (ALE-100): mindestens eine freie Wortart des Themas mit mindestens einem freien Merkmal des Themas.
 * "Alles gemischt", wenn eines der anderen Themen verfügbar ist.
 */
export function isTopicAvailable(topic: Topic, unlocked: Unlocked): boolean {
  if (topic === "gemischt") return SINGLE_TOPICS.some((t) => isTopicAvailable(t, unlocked));
  return TOPIC_PARADIGMS[topic].some((p) => [...featuresForParadigm(p, unlocked)].some((k) => topicFeature(topic, k)));
}

export function availableTopics(unlocked: Unlocked): Topic[] {
  return TOPICS.filter((t) => isTopicAvailable(t, unlocked));
}

/** Fragt das Thema diese Form ab? Für „Jetzt üben“ auf der Lektionsseite (ALE-102); „Alles gemischt“ nie. */
export function topicCovers(topic: Topic, paradigm: Paradigm, key: FeatureKey): boolean {
  return topic !== "gemischt" && TOPIC_PARADIGMS[topic].includes(paradigm) && topicFeature(topic, key);
}

/** Passt die Fertigkeit zum Wort? (verb.praesens nur regelmäßige Verben, esse/posse nur diese, subst.* nur Substantive) */
export function skillFits(skill: TopicSkill, lex: Lexeme): boolean {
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
  skillKey: TopicSkill;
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

export type Rng = () => number;
export const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length) % items.length];

/** Merkmale des Wortes, die der Lernende kennt (ALE-100). */
export function knownKeys(lex: Lexeme, unlocked: Unlocked): FeatureKey[] {
  const free = featuresFor(lex, unlocked);
  return validKeys(lex).filter((k) => free.has(k));
}

/** Ziel-Merkmale je Thema (Bilden, Formen beim Bestimmen), nur freigeschaltete. */
function topicKeys(topic: SingleTopic, lex: Lexeme, unlocked: Unlocked): FeatureKey[] {
  return knownKeys(lex, unlocked).filter((k) => topicFeature(topic, k));
}

function entriesFor(topic: SingleTopic, entries: readonly TaskEntry[], unlocked: Unlocked): TaskEntry[] {
  return entries.filter((e) => skillFits(TOPIC_SKILL[topic], e.lexeme) && topicKeys(topic, e.lexeme, unlocked).length > 0);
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

function chainFor(topic: SingleTopic, lex: Lexeme, unlocked: Unlocked, rng: Rng): { startKey: FeatureKey; steps: ChainStep[] } | null {
  const keys = knownKeys(lex, unlocked);
  const allowed = topic === "nom-akk" ? keys.filter((k) => !k.startsWith("dat.")) : keys;
  if (!allowed.length) return null;
  const startKey = allowed[0];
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

/** Chips beim Bestimmen: nur Merkmale der Wortart, die der Lernende kennt (ALE-100). */
export function chipsFor(lex: Lexeme, unlocked: Unlocked): readonly FeatureKey[] {
  const free = featuresFor(lex, unlocked);
  return (isVerbParadigm(lex.paradigm) ? VERB_KEYS : NOUN_KEYS).filter((k) => free.has(k));
}

function makeTask(topic: SingleTopic, entry: TaskEntry, id: string, unlocked: Unlocked, rng: Rng): Task | null {
  const { lexeme: lex, word } = entry;
  const base = { id, vocabId: lex.vocabId, skillKey: TOPIC_SKILL[topic], word };
  const roll = rng();
  const chips = chipsFor(lex, unlocked);

  if (roll < 0.2) {
    const chain = chainFor(topic, lex, unlocked, rng);
    if (chain) return { ...base, type: "chain", start: formOf(lex, chain.startKey)!, ...chain };
  }
  if (roll < 0.6) {
    // Dativ: auch Fallen (z. B. -ae als Nom. Pl.) zum Bestimmen anbieten, soweit freigeschaltet
    const keys = topic === "dativ" && rng() < 0.4 ? knownKeys(lex, unlocked) : topicKeys(topic, lex, unlocked);
    if (!keys.length) return null;
    const key = pick(keys, rng);
    return { ...base, type: "identify", form: formOf(lex, key)!, key, chips };
  }
  const keys = topicKeys(topic, lex, unlocked);
  if (!keys.length) return null;
  const key = pick(keys, rng);
  return { ...base, type: "build", key, label: describe(key) };
}

export const ROUND_SIZE = 10;

/**
 * Eine Runde Aufgaben; bei "gemischt" kommt jede Aufgabe aus einem zufälligen verfügbaren Thema mit passenden Wörtern.
 * Nur freigeschaltete Themen, Wortarten und Merkmale (ALE-100).
 */
export function buildTasks(topic: Topic, entries: readonly TaskEntry[], unlocked: Unlocked, rng: Rng = Math.random, count = ROUND_SIZE): Task[] {
  const topics = (topic === "gemischt" ? SINGLE_TOPICS : [topic]).filter((t) => isTopicAvailable(t, unlocked) && entriesFor(t, entries, unlocked).length > 0);
  if (!topics.length) return [];
  const tasks: Task[] = [];
  for (let i = 0; tasks.length < count && i < count * 5; i++) {
    const t = pick(topics, rng);
    const task = makeTask(t, pick(entriesFor(t, entries, unlocked), rng), String(tasks.length + 1), unlocked, rng);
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

/**
 * Bestimmen: richtig nur, wenn genau alle gültigen Bestimmungen angetippt sind – gezählt werden nur freigeschaltete
 * (`known` = `featuresFor(lex, unlocked)`, ALE-100): puellae vor dem Dativ ist nur Nom. Pl.
 */
export function gradeIdentify(lex: Lexeme, key: FeatureKey, chosen: readonly string[], known: ReadonlySet<FeatureKey>): GradeOutcome {
  const form = formOf(lex, key) ?? "";
  const expected = analyze(form, [lex], known).map((a) => a.key);
  const given = new Set(chosen);
  const correct = given.size === expected.length && expected.every((k) => given.has(k));
  return { correct, expected, solution: `„${form}“ ist ${or(expected)}`, diagnosis: null, table: formTable(lex, known) };
}

/** Bilden (auch ein Schritt der Formenkette): Vergleich ohne Längenzeichen, Groß-/Kleinschreibung egal. */
export function gradeBuild(lex: Lexeme, key: FeatureKey, input: string, known: ReadonlySet<FeatureKey>): GradeOutcome {
  const expected = formOf(lex, key) ?? "";
  const given = plain(input);
  const correct = !!given && given === expected;
  let diagnosis: string | null = null;
  if (!correct && given) {
    const other = analyze(given, [lex], known).map((a) => a.key);
    if (other.length) diagnosis = `„${given}“ ist ${or(other)} – gefragt war ${describe(key)} (${expected}).`;
  }
  return { correct, expected, solution: expected, diagnosis, table: formTable(lex, known) };
}

export function isFeatureKey(v: unknown): v is VerbKey | NounKey {
  return isVerbKey(v) || isNounKey(v);
}
