import {
  ALL_FEATURES,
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
import {
  IRREGULAR_VERB_PARADIGMS,
  LEITNER_SKILL_KEYS,
  REGULAR_VERB_PARADIGMS,
  featuresFor,
  featuresForParadigm,
  unlockedSkillsFor,
  type LeitnerSkillKey,
  type Unlocked,
} from "@/lib/latin/skills";

/**
 * Übungen des Formentrainers (ALE-99): Bestimmen per Chips, Bilden per Eingabe, Formenkette; ALE-104: Einordnen in
 * eine Tabelle (mit Fallen) und Form → Lernform. Aufgaben werden erzeugt und ohne Lösungen ausgeliefert; die Bewertung
 * erzeugt die Formen jedes Mal neu (zustandslos).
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

export const TASK_TYPES = ["identify", "build", "chain", "sort", "lemma"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

/** Aufgaben zu einem Wort und einem Merkmal, bewertet über /api/grammar/answer (sort/lemma haben eigene Routen). */
export const FORM_TASK_TYPES = ["identify", "build", "chain"] as const satisfies readonly TaskType[];
export type FormTaskType = (typeof FORM_TASK_TYPES)[number];

export function isTopic(v: unknown): v is Topic {
  return typeof v === "string" && (TOPICS as readonly string[]).includes(v);
}

export function isTopicSkill(v: unknown): v is TopicSkill {
  return typeof v === "string" && (TOPIC_SKILLS as readonly string[]).includes(v);
}

export function isTaskType(v: unknown): v is TaskType {
  return typeof v === "string" && (TASK_TYPES as readonly string[]).includes(v);
}

export function isFormTaskType(v: unknown): v is FormTaskType {
  return typeof v === "string" && (FORM_TASK_TYPES as readonly string[]).includes(v);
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

/** Kachel beim Einordnen: eine Form oder eine Falle (Wort der Wortart „sonstige“), ohne Kennzeichnung. */
export interface SortItem {
  vocabId: string;
  form: string;
}

/**
 * Einordnen (ALE-104): Kacheln in die Tabelle Person × Numerus bzw. Kasus × Numerus legen oder als „keine Form“
 * markieren. `cells`: die freigeschalteten Merkmale der Wortart. Die Zahl der Fallen steht nirgends.
 */
export interface SortTask {
  id: string;
  type: "sort";
  skillKey: TopicSkill;
  cells: readonly FeatureKey[];
  items: SortItem[];
}

export interface LemmaChoice {
  vocabId: string;
  text: string;
}

/**
 * Form → Lernform (ALE-104): zur Form die Lernform und die Bedeutung wählen. Lernformen und Bedeutungen sind getrennt
 * gemischt; die Aufgabe nennt das Zielwort nicht.
 */
export interface LemmaTask {
  id: string;
  type: "lemma";
  skillKey: TopicSkill;
  form: string;
  lemmas: LemmaChoice[];
  meanings: LemmaChoice[];
}

/** Aufgaben zu einem Wort (Bestimmen, Bilden, Formenkette). */
export type WordTask = IdentifyTask | BuildTask | ChainTask;
export type Task = WordTask | SortTask | LemmaTask;

/** Fallen-Kandidat beim Einordnen: sichtbares Latein-Wort der Wortart „sonstige“. */
export interface TrapWord {
  vocabId: string;
  term: string;
}

export interface TaskEntry {
  lexeme: Lexeme;
  word: TaskWord;
}

export type Rng = () => number;
export const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length) % items.length];

export const shuffle = <T>(items: readonly T[], rng: Rng): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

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

/** Eine Falle: einzelnes Wort aus Buchstaben (kein „et … et“, keine Wendung). */
export function isTrapTerm(term: string): boolean {
  return /^\p{L}+$/u.test(term.trim());
}

const SORT_FORMS = 4;
export const MIN_SORT_FORMS = 3;
export const MAX_SORT_ITEMS = 8;

/**
 * Einordnen: bis zu vier Formen verschiedener Schreibweise (möglichst aus verschiedenen Wörtern) aus den Wörtern des
 * Themas, nom-akk ohne Dativ, dativ mit mindestens einer Dativform; dazu ein bis zwei Fallen, wenn es welche gibt.
 * Fallen sind keine Form eines Wortes der Aufgabe (auch keine gesperrte). Formen und Fallen erscheinen ohne
 * Längenzeichen, damit die Schreibweise nichts verrät.
 */
function sortFor(topic: SingleTopic, entries: readonly TaskEntry[], unlocked: Unlocked, traps: readonly TrapWord[], rng: Rng): Omit<SortTask, "id" | "type"> | null {
  const words = entriesFor(topic, entries, unlocked);
  const pairs = shuffle(
    words.flatMap((e) =>
      knownKeys(e.lexeme, unlocked)
        .filter((k) => topic !== "nom-akk" || !k.startsWith("dat."))
        .map((key) => ({ entry: e, key, form: formOf(e.lexeme, key)! })),
    ),
    rng,
  );
  const dat = pairs.filter((p) => p.key.startsWith("dat."));
  if (topic === "dativ" && !dat.length) return null;
  const chosen: typeof pairs = topic === "dativ" ? [dat[0]] : [];
  // keine gleiche Schreibweise und keine Form, die auch ein anderes gewähltes Wort bildet (sonst wären zwei Felder richtig)
  const clashes = (p: (typeof pairs)[number]) =>
    chosen.some((c) => c.form === p.form || (c.entry !== p.entry && (analyze(p.form, [c.entry.lexeme], ALL_FEATURES).length > 0 || analyze(c.form, [p.entry.lexeme], ALL_FEATURES).length > 0)));
  const take = (p: (typeof pairs)[number]) => chosen.length < SORT_FORMS && !clashes(p) && chosen.push(p);
  // erst je Wort eine Form, dann auffüllen
  for (const p of pairs) if (!chosen.some((c) => c.entry === p.entry)) take(p);
  for (const p of pairs) take(p);
  if (chosen.length < MIN_SORT_FORMS) return null;

  const lexemes = [...new Set(chosen.map((c) => c.entry.lexeme))];
  // keine Form irgendeines übbaren Wortes (sonst stünde unter „keine Form“ z. B. ein Substantiv neben Verbformen)
  const all = entries.map((e) => e.lexeme);
  const candidates = traps.filter((t) => isTrapTerm(t.term) && analyze(t.term, all, ALL_FEATURES).length === 0);
  const trapItems: SortItem[] = [];
  const count = Math.min(candidates.length, rng() < 0.5 ? 1 : 2);
  for (const t of shuffle(candidates, rng)) {
    if (trapItems.length >= count) break;
    const form = plain(t.term);
    if (!chosen.some((c) => c.form === form) && !trapItems.some((x) => x.form === form)) trapItems.push({ vocabId: t.vocabId, form });
  }
  const free = new Set(lexemes.flatMap((l) => [...chipsFor(l, unlocked)]));
  const kindKeys: readonly FeatureKey[] = isVerbParadigm(lexemes[0].paradigm) ? VERB_KEYS : NOUN_KEYS;
  return {
    skillKey: TOPIC_SKILL[topic],
    cells: kindKeys.filter((k) => free.has(k)),
    items: shuffle([...chosen.map((c) => ({ vocabId: c.entry.word.vocabId, form: c.form })), ...trapItems], rng),
  };
}

const MAX_LEMMA_DISTRACTORS = 3;
const meaningText = (e: TaskEntry) => e.word.meanings.join(", ");
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Form → Lernform: eine Form des Wortes, dazu bis zu drei Ablenker aus den Wörtern des Themas (gleiches Paradigma
 * zuerst). Ablenker bilden die Form nicht (auch nicht gesperrt) und unterscheiden sich in Lernform und Bedeutung.
 */
function lemmaFor(topic: SingleTopic, entry: TaskEntry, entries: readonly TaskEntry[], unlocked: Unlocked, rng: Rng): Omit<LemmaTask, "id" | "type"> | null {
  const { lexeme: lex } = entry;
  const keys = topicKeys(topic, lex, unlocked);
  if (!keys.length || !meaningText(entry).trim()) return null;
  const form = formOf(lex, pick(keys, rng))!;
  const pool = shuffle(
    entriesFor(topic, entries, unlocked).filter((e) => e !== entry && meaningText(e).trim() && analyze(form, [e.lexeme], ALL_FEATURES).length === 0),
    rng,
  );
  const ordered = [...pool.filter((e) => e.lexeme.paradigm === lex.paradigm), ...pool.filter((e) => e.lexeme.paradigm !== lex.paradigm)];
  const chosen: TaskEntry[] = [entry];
  for (const e of ordered) {
    if (chosen.length > MAX_LEMMA_DISTRACTORS) break;
    if (chosen.some((c) => c.lexeme.lemma === e.lexeme.lemma || sameText(meaningText(c), meaningText(e)))) continue;
    chosen.push(e);
  }
  if (chosen.length < 2) return null;
  return {
    skillKey: TOPIC_SKILL[topic],
    form,
    lemmas: shuffle(chosen.map((e) => ({ vocabId: e.word.vocabId, text: e.word.term })), rng),
    meanings: shuffle(chosen.map((e) => ({ vocabId: e.word.vocabId, text: meaningText(e) })), rng),
  };
}

interface RoundContext {
  entries: readonly TaskEntry[];
  traps: readonly TrapWord[];
}

function makeTask(topic: SingleTopic, entry: TaskEntry, id: string, unlocked: Unlocked, rng: Rng, ctx: RoundContext): Task | null {
  const { lexeme: lex, word } = entry;
  const base = { id, vocabId: lex.vocabId, skillKey: TOPIC_SKILL[topic], word };
  const roll = rng();
  const chips = chipsFor(lex, unlocked);

  if (roll < 0.15) {
    const chain = chainFor(topic, lex, unlocked, rng);
    if (chain) return { ...base, type: "chain", start: formOf(lex, chain.startKey)!, ...chain };
  } else if (roll < 0.25) {
    const sort = sortFor(topic, ctx.entries, unlocked, ctx.traps, rng);
    if (sort) return { id, type: "sort", ...sort };
  } else if (roll < 0.35) {
    const lemma = lemmaFor(topic, entry, ctx.entries, unlocked, rng);
    if (lemma) return { id, type: "lemma", ...lemma };
  }
  if (roll < 0.65) {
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
 * Nur freigeschaltete Themen, Wortarten und Merkmale (ALE-100). `traps`: Fallen-Kandidaten fürs Einordnen (ALE-104).
 */
export function buildTasks(
  topic: Topic,
  entries: readonly TaskEntry[],
  unlocked: Unlocked,
  rng: Rng = Math.random,
  count = ROUND_SIZE,
  traps: readonly TrapWord[] = [],
): Task[] {
  const topics = (topic === "gemischt" ? SINGLE_TOPICS : [topic]).filter((t) => isTopicAvailable(t, unlocked) && entriesFor(t, entries, unlocked).length > 0);
  if (!topics.length) return [];
  const tasks: Task[] = [];
  for (let i = 0; tasks.length < count && i < count * 5; i++) {
    const t = pick(topics, rng);
    const task = makeTask(t, pick(entriesFor(t, entries, unlocked), rng), String(tasks.length + 1), unlocked, rng, { entries, traps });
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
  // ALE-104: angetippte falsche Bestimmung, die eine andere (freigeschaltete) Form desselben Wortes ist
  const notes = correct
    ? []
    : chosen.filter((k): k is FeatureKey => isFeatureKey(k) && !expected.includes(k) && known.has(k) && formOf(lex, k) !== null);
  // gleiche Schreibweise (z. B. templum als Nom. und Akk. Sg.) in einem Satz
  const byForm = new Map<string, FeatureKey[]>();
  for (const k of notes) byForm.set(formOf(lex, k)!, [...(byForm.get(formOf(lex, k)!) ?? []), k]);
  const diagnosis = byForm.size ? [...byForm].map(([f, keys]) => `„${f}“ ist ${or(keys)} – gefragt war ${or(expected)} (${form}).`).join(" ") : null;
  return { correct, expected, solution: `„${form}“ ist ${or(expected)}`, diagnosis, table: formTable(lex, known) };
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

/** Eine Kachel zur Bewertung: das Wort (null = Falle), die Form und die gewählte Zelle (null = „keine Form“). */
export interface SortTile {
  vocabId: string;
  lex: Lexeme | null;
  form: string;
  cell: FeatureKey | null;
  /** Freigeschaltete Merkmale des Wortes (leer bei Fallen). */
  known: ReadonlySet<FeatureKey>;
}

export interface SortItemResult {
  vocabId: string;
  form: string;
  correct: boolean;
  /** Richtige Zellen; leer = keine Form (Falle). */
  expected: FeatureKey[];
}

export interface SortOutcome {
  correct: boolean;
  items: SortItemResult[];
}

/** Einordnen: eine Form gehört in eine ihrer (freigeschalteten) Zellen, eine Falle zu „keine Form“. */
export function gradeSort(tiles: readonly SortTile[]): SortOutcome {
  const items = tiles.map((t) => {
    const expected = t.lex ? analyze(t.form, [t.lex], t.known).map((a) => a.key) : [];
    const correct = t.lex ? t.cell !== null && expected.includes(t.cell) : t.cell === null;
    return { vocabId: t.vocabId, form: plain(t.form), correct, expected };
  });
  return { correct: items.every((i) => i.correct), items };
}

/**
 * Lernstand beim Einordnen: Fertigkeiten der Formen (über alle richtigen Zellen). Falsch ist eine Fertigkeit, wenn eine
 * ihrer Kacheln falsch liegt; Fallen zählen nur im Gesamtergebnis.
 */
export function sortSkills(tiles: readonly SortTile[], outcome: SortOutcome, unlocked: Unlocked): { right: LeitnerSkillKey[]; wrong: LeitnerSkillKey[] } {
  const right = new Set<LeitnerSkillKey>();
  const wrong = new Set<LeitnerSkillKey>();
  tiles.forEach((t, i) => {
    if (!t.lex) return;
    const r = outcome.items[i];
    for (const skill of unlockedSkillsFor(t.lex, r.expected, unlocked)) (r.correct ? right : wrong).add(skill);
  });
  // Katalog-Reihenfolge, wie skillsFor
  return { right: LEITNER_SKILL_KEYS.filter((k) => right.has(k) && !wrong.has(k)), wrong: LEITNER_SKILL_KEYS.filter((k) => wrong.has(k)) };
}

export interface LemmaCandidate {
  lex: Lexeme;
  term: string;
  meanings: string[];
  known: ReadonlySet<FeatureKey>;
}

export interface LemmaOutcome {
  correct: boolean;
  /** Wörter, zu denen die Form gehört. */
  expected: string[];
  /** z. B. „fugit“ gehört zu fugere, fugiō – „fliehen“. */
  solution: string;
  table: TableRow[];
}

/** Kandidaten, die die Form (freigeschaltet) bilden. */
export function lemmaMatches(form: string, candidates: readonly LemmaCandidate[]): LemmaCandidate[] {
  return candidates.filter((c) => analyze(form, [c.lex], c.known).length > 0);
}

/** Form → Lernform: richtig, wenn das gewählte Wort die Form bildet und seine Bedeutung gewählt ist. */
export function gradeLemma(form: string, candidates: readonly LemmaCandidate[], lemma: string, meaning: string): LemmaOutcome {
  const matching = lemmaMatches(form, candidates);
  const correct = lemma === meaning && matching.some((c) => c.lex.vocabId === lemma);
  const target = matching.find((c) => c.lex.vocabId === lemma) ?? matching[0];
  return {
    correct,
    expected: matching.map((c) => c.lex.vocabId),
    solution: target ? `„${plain(form)}“ gehört zu ${target.term} – „${target.meanings.join(", ")}“.` : "",
    table: target ? formTable(target.lex, target.known) : [],
  };
}

/** Fertigkeiten beim Form → Lernform: die der Wörter, zu denen die Form gehört, über ihre Bestimmungen. */
export function lemmaSkills(form: string, candidates: readonly LemmaCandidate[], unlocked: Unlocked): LeitnerSkillKey[] {
  const skills = new Set<LeitnerSkillKey>();
  for (const c of lemmaMatches(form, candidates)) {
    for (const s of unlockedSkillsFor(c.lex, analyze(form, [c.lex], c.known).map((a) => a.key), unlocked)) skills.add(s);
  }
  return LEITNER_SKILL_KEYS.filter((k) => skills.has(k));
}

export type TaskCheck = { ok: true } | { ok: false; status: 400 | 409; error: string };

/** Kachel zur Prüfung: Wort (null = keine Form), Wortart und Eintrag aus der DB, Form und Zelle vom Client. */
export interface SortCheckTile {
  lex: Lexeme | null;
  term: string;
  form: string;
  cell: FeatureKey | null;
}

/**
 * Prüft eine vom Client zurückgeschickte Einordnen-Aufgabe gegen Wörter und Freischaltung. 400: passt nicht zusammen
 * (keine Form des Wortes, Falle ist eine Form, gemischte Wortarten); 409: Freischaltung geändert.
 */
export function checkSort(skill: TopicSkill, tiles: readonly SortCheckTile[], unlocked: Unlocked): TaskCheck {
  const words = tiles.filter((t) => t.lex !== null).map((t) => ({ ...t, lex: t.lex! }));
  if (words.length < MIN_SORT_FORMS) return { ok: false, status: 400, error: `needs at least ${MIN_SORT_FORMS} forms` };
  if (words.some((t) => !skillFits(skill, t.lex))) return { ok: false, status: 400, error: "skillKey does not fit the word" };
  const sameKind = isVerbParadigm(words[0].lex.paradigm) ? isVerbKey : isNounKey;
  if (tiles.some((t) => t.cell !== null && !sameKind(t.cell))) return { ok: false, status: 400, error: "cell does not fit the words" };
  if (words.some((t) => analyze(t.form, [t.lex], ALL_FEATURES).length === 0)) return { ok: false, status: 400, error: "form does not fit the word" };
  for (const t of tiles) {
    if (t.lex) continue;
    if (!isTrapTerm(t.term) || plain(t.form) !== plain(t.term)) return { ok: false, status: 400, error: "trap does not fit the word" };
    if (words.some((w) => analyze(t.form, [w.lex], ALL_FEATURES).length)) return { ok: false, status: 400, error: "trap is a form" };
  }
  if (!isTopicAvailable(topicOfSkill(skill), unlocked)) return { ok: false, status: 409, error: "topic locked" };
  if (words.some((t) => analyze(t.form, [t.lex], featuresFor(t.lex, unlocked)).length === 0)) return { ok: false, status: 409, error: "form locked" };
  return { ok: true };
}

/** Prüft eine Form → Lernform-Aufgabe: alle Kandidaten passen zum Thema, die Form gehört (freigeschaltet) zu einem davon. */
export function checkLemma(skill: TopicSkill, form: string, lexemes: readonly Lexeme[], unlocked: Unlocked): TaskCheck {
  if (lexemes.some((l) => !skillFits(skill, l))) return { ok: false, status: 400, error: "skillKey does not fit the word" };
  if (!lexemes.some((l) => analyze(form, [l], ALL_FEATURES).length)) return { ok: false, status: 400, error: "form does not fit the words" };
  if (!isTopicAvailable(topicOfSkill(skill), unlocked)) return { ok: false, status: 409, error: "topic locked" };
  if (!lexemes.some((l) => analyze(form, [l], featuresFor(l, unlocked)).length)) return { ok: false, status: 409, error: "form locked" };
  return { ok: true };
}
