import { NOUN_KEYS, NOUN_PARADIGMS, VERB_KEYS, VERB_PARADIGMS, type FeatureKey, type Lexeme, type Paradigm, type VerbParadigm } from "@/lib/latin/forms";

/**
 * Fertigkeiten des Formentrainers (ALE-100). Der Admin hakt pro Lektion an, welche Fertigkeiten sie einführt
 * (Tabelle LessonSkill); freigeschaltet ist, was die für den Lernenden sichtbaren Latein-Lektionen einführen.
 * Schlüssel sind stabil und werden nie umbenannt; die vier Themen-Schlüssel aus ALE-99 stehen auch in
 * GrammarAttempt.skillKey. Der Katalog kennt bewusst keine Zuordnung zu Büchern oder Lektionen.
 */

export const SKILL_GROUPS = ["subst-kasus", "subst-dekl", "verb-person", "verb-konj", "verb-unregelmaessig", "satz"] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export const SKILL_GROUP_LABELS: Record<SkillGroup, string> = {
  "subst-kasus": "Substantive: Kasus",
  "subst-dekl": "Substantive: Deklinationen",
  "verb-person": "Verben: Personen",
  "verb-konj": "Verben: Konjugationen",
  "verb-unregelmaessig": "Verben: unregelmäßig",
  satz: "Satzlehre",
};

export interface Skill {
  key: string;
  label: string;
  group: SkillGroup;
  /** Merkmale, die die Fertigkeit freischaltet (für regelmäßige Wörter; esse/posse siehe `featuresForParadigm`). */
  features: readonly FeatureKey[];
  /** Wortarten, deren Wörter geübt werden dürfen. */
  paradigms: readonly Paradigm[];
}

const nounKeys = (c: string) => NOUN_KEYS.filter((k) => k.startsWith(`${c}.`));

export const SKILL_CATALOG = [
  { key: "subst.nom", label: "Nominativ (Sg. und Pl.)", group: "subst-kasus", features: nounKeys("nom"), paradigms: [] },
  { key: "subst.akk", label: "Akkusativ (Sg. und Pl.)", group: "subst-kasus", features: nounKeys("akk"), paradigms: [] },
  { key: "subst.nom-akk", label: "Nominativ und Akkusativ", group: "subst-kasus", features: [...nounKeys("nom"), ...nounKeys("akk")], paradigms: [] },
  { key: "subst.dat", label: "Dativ (Sg. und Pl.)", group: "subst-kasus", features: nounKeys("dat"), paradigms: [] },
  { key: "subst.dekl-a", label: "a-Deklination", group: "subst-dekl", features: [], paradigms: ["decl-a"] },
  { key: "subst.dekl-o", label: "o-Deklination", group: "subst-dekl", features: [], paradigms: ["decl-o"] },
  { key: "subst.dekl-kons", label: "konsonantische Deklination", group: "subst-dekl", features: [], paradigms: ["decl-kons"] },
  { key: "verb.3p", label: "Präsens: 3. Person (Sg. und Pl.)", group: "verb-person", features: ["3sg", "3pl"], paradigms: [] },
  { key: "verb.1-2p", label: "Präsens: 1. und 2. Person", group: "verb-person", features: ["1sg", "2sg", "1pl", "2pl"], paradigms: [] },
  { key: "verb.praesens", label: "Präsens: alle Personen", group: "verb-person", features: VERB_KEYS, paradigms: [] },
  { key: "verb.konj-a", label: "a-Konjugation", group: "verb-konj", features: [], paradigms: ["conj-a"] },
  { key: "verb.konj-e", label: "e-Konjugation", group: "verb-konj", features: [], paradigms: ["conj-e"] },
  { key: "verb.konj-i", label: "i-Konjugation", group: "verb-konj", features: [], paradigms: ["conj-i"] },
  { key: "verb.konj-kons", label: "konsonantische Konjugation", group: "verb-konj", features: [], paradigms: ["conj-kons"] },
  { key: "verb.konj-kons-i", label: "konsonantische Konjugation mit i-Erweiterung", group: "verb-konj", features: [], paradigms: ["conj-kons-i"] },
  { key: "verb.esse-posse", label: "esse und posse (alle Personen)", group: "verb-unregelmaessig", features: [], paradigms: ["esse", "posse"] },
  // ALE-103: Satzlehre. Schaltet keine Formen frei; frei, wenn angehakt und die nötigen Formen frei sind (`leitnerSkillUnlocked`).
  { key: "satz.subjekt-praedikat", label: "Subjekt und Prädikat (Kongruenz)", group: "satz", features: [], paradigms: [] },
  { key: "satz.akk-objekt", label: "Akkusativ-Objekt", group: "satz", features: [], paradigms: [] },
  { key: "satz.dat-objekt", label: "Dativ-Objekt", group: "satz", features: [], paradigms: [] },
] as const satisfies readonly Skill[];

export type SkillKey = (typeof SKILL_CATALOG)[number]["key"];

export const SKILL_KEYS: readonly SkillKey[] = SKILL_CATALOG.map((s) => s.key);
const BY_KEY = new Map<string, Skill>(SKILL_CATALOG.map((s) => [s.key, s]));

export function isSkillKey(v: unknown): v is SkillKey {
  return typeof v === "string" && BY_KEY.has(v);
}

export function skillLabel(key: SkillKey): string {
  return BY_KEY.get(key)!.label;
}

/** Regelmäßige Konjugationen und Deklinationen; esse/posse nur über `verb.esse-posse`. */
export const REGULAR_VERB_PARADIGMS: readonly VerbParadigm[] = VERB_PARADIGMS.filter((p) => p !== "esse" && p !== "posse");
export const IRREGULAR_VERB_PARADIGMS: readonly VerbParadigm[] = ["esse", "posse"];

export interface Unlocked {
  /** Übergang: mindestens eine sichtbare Latein-Lektion ohne Fertigkeit (oder keine) – alles frei wie vor ALE-100. */
  all: boolean;
  skills: ReadonlySet<SkillKey>;
  /** Merkmale regelmäßiger Wörter; Merkmale eines Wortes immer über `featuresFor` lesen. */
  features: ReadonlySet<FeatureKey>;
  paradigms: ReadonlySet<Paradigm>;
}

const ALL_FEATURE_SET: ReadonlySet<FeatureKey> = new Set<FeatureKey>([...VERB_KEYS, ...NOUN_KEYS]);
const VERB_KEY_SET: ReadonlySet<FeatureKey> = new Set<FeatureKey>(VERB_KEYS);
const EMPTY: ReadonlySet<FeatureKey> = new Set<FeatureKey>();

export const ALL_UNLOCKED: Unlocked = {
  all: true,
  skills: new Set(SKILL_KEYS),
  features: ALL_FEATURE_SET,
  paradigms: new Set<Paradigm>([...VERB_PARADIGMS, ...NOUN_PARADIGMS]),
};

/**
 * Freischaltung aus den für den Lernenden sichtbaren Latein-Lektionen mit ihren Fertigkeiten.
 * 1. Übergang: Hat eine dieser Lektionen keine (bekannte) Fertigkeit oder gibt es keine, ist alles frei.
 * 2. Sonst Vereinigung der Merkmale und Wortarten über alle Lektionen.
 * 3. Rückfall je Lektion und Gruppe: Führt eine Lektion einen Kasus ein, aber keine Deklination, bringt sie alle
 *    Deklinationen mit; eine Person ohne Konjugation alle regelmäßigen Konjugationen. So schaltet jeder
 *    Themen-Schlüssel sein Thema allein frei, und eine weitere freigegebene Lektion sperrt nie etwas (monoton).
 * 4. Merkmale gelten für alle freien Wortarten (Kreuzprodukt).
 * 5. esse/posse: nur über `verb.esse-posse`, dann immer mit allen sechs Personen (`featuresForParadigm`).
 */
export function unlockedFrom(lessons: readonly { skills: readonly string[] }[]): Unlocked {
  const perLesson = lessons.map((l) => l.skills.filter(isSkillKey));
  if (perLesson.length === 0 || perLesson.some((s) => s.length === 0)) return ALL_UNLOCKED;

  const skills = new Set<SkillKey>(perLesson.flat());
  const features = new Set<FeatureKey>();
  const paradigms = new Set<Paradigm>();
  for (const lesson of perLesson) {
    const own = lesson.map((key) => BY_KEY.get(key)!);
    const ownFeatures = own.flatMap((s) => s.features);
    const ownParadigms = own.flatMap((s) => s.paradigms);
    ownFeatures.forEach((f) => features.add(f));
    ownParadigms.forEach((p) => paradigms.add(p));
    const fallback = (keys: readonly FeatureKey[], group: readonly Paradigm[]) => {
      if (keys.some((k) => ownFeatures.includes(k)) && !group.some((p) => ownParadigms.includes(p))) group.forEach((p) => paradigms.add(p));
    };
    fallback(NOUN_KEYS, NOUN_PARADIGMS);
    fallback(VERB_KEYS, REGULAR_VERB_PARADIGMS);
  }
  return { all: false, skills, features, paradigms };
}

/** Freigeschaltete Merkmale für Wörter einer Wortart (leer, wenn die Wortart gesperrt ist). */
export function featuresForParadigm(paradigm: Paradigm, unlocked: Unlocked): ReadonlySet<FeatureKey> {
  if (!unlocked.paradigms.has(paradigm)) return EMPTY;
  if ((IRREGULAR_VERB_PARADIGMS as readonly string[]).includes(paradigm)) return VERB_KEY_SET;
  return unlocked.features;
}

/** Freigeschaltete Merkmale eines Wortes – Ziele, Chips, Bewertung und Formentabelle lesen nur diese. */
export function featuresFor(lex: Lexeme, unlocked: Unlocked): ReadonlySet<FeatureKey> {
  return featuresForParadigm(lex.paradigm, unlocked);
}

/**
 * Leitner-Einheiten (ALE-101): die feinen Fertigkeiten, jeweils × Modus erkennen/bilden. Die Sammel-Schlüssel
 * `subst.nom-akk` und `verb.praesens` sind Obermengen anderer Fertigkeiten; sie bleiben Themen-Schlüssel in
 * GrammarAttempt.skillKey, bekommen aber keinen eigenen Lernstand.
 */
export const COLLECTIVE_SKILL_KEYS = ["subst.nom-akk", "verb.praesens"] as const satisfies readonly SkillKey[];
export type LeitnerSkillKey = Exclude<SkillKey, (typeof COLLECTIVE_SKILL_KEYS)[number]>;

export const LEITNER_SKILL_KEYS: readonly LeitnerSkillKey[] = SKILL_KEYS.filter(
  (k): k is LeitnerSkillKey => !(COLLECTIVE_SKILL_KEYS as readonly string[]).includes(k),
);

export function isLeitnerSkillKey(v: unknown): v is LeitnerSkillKey {
  return typeof v === "string" && (LEITNER_SKILL_KEYS as readonly string[]).includes(v);
}

/** Fertigkeiten der Satzlehre (ALE-103): Leitner-Einheiten nur im Modus „erkennen“, Formaufgaben treffen sie nie. */
export const SENTENCE_SKILL_KEYS = ["satz.subjekt-praedikat", "satz.akk-objekt", "satz.dat-objekt"] as const satisfies readonly LeitnerSkillKey[];
export type SentenceSkillKey = (typeof SENTENCE_SKILL_KEYS)[number];

export function isSentenceSkillKey(v: unknown): v is SentenceSkillKey {
  return typeof v === "string" && (SENTENCE_SKILL_KEYS as readonly string[]).includes(v);
}

const someFree = (unlocked: Unlocked, keys: readonly FeatureKey[]) => keys.some((k) => unlocked.features.has(k));

/**
 * Formen, ohne die ein Satz der Fertigkeit nicht entsteht: Subjekt im Nominativ und Prädikat in der 3. Person (regelmäßig
 * oder esse), dazu der Kasus des Objekts.
 */
function sentenceFormsFree(key: SentenceSkillKey, unlocked: Unlocked): boolean {
  const core = someFree(unlocked, ["nom.sg", "nom.pl"]) && (someFree(unlocked, ["3sg", "3pl"]) || unlocked.paradigms.has("esse"));
  if (key === "satz.akk-objekt") return core && someFree(unlocked, ["akk.sg", "akk.pl"]);
  if (key === "satz.dat-objekt") return core && someFree(unlocked, ["dat.sg", "dat.pl"]);
  return core;
}

const isIrregular = (p: Paradigm) => (IRREGULAR_VERB_PARADIGMS as readonly string[]).includes(p);

/**
 * Fertigkeiten, die eine Antwort trifft (ALE-101): die Fertigkeit der Wortart (Deklination, Konjugation, esse/posse)
 * und die Fertigkeiten der abgefragten Merkmale (Kasus bzw. Person) – Merkmals-Fertigkeiten nur bei Substantiven und
 * regelmäßigen Verben, esse/posse laufen nur über `verb.esse-posse` (wie `featuresForParadigm`). Katalog-Reihenfolge.
 */
export function skillsFor(lex: Pick<Lexeme, "paradigm">, keys: readonly FeatureKey[]): LeitnerSkillKey[] {
  return LEITNER_SKILL_KEYS.filter((key) => {
    const skill = BY_KEY.get(key)!;
    if (skill.paradigms.length) return skill.paradigms.includes(lex.paradigm);
    if (isIrregular(lex.paradigm)) return false;
    const kindKeys: readonly FeatureKey[] = (VERB_PARADIGMS as readonly string[]).includes(lex.paradigm) ? VERB_KEYS : NOUN_KEYS;
    return keys.some((k) => kindKeys.includes(k) && skill.features.includes(k));
  });
}

/**
 * Hat die Fertigkeit für den Lernenden Lernstand? Wortart-Fertigkeiten, wenn eine ihrer Wortarten frei ist, Merkmals-
 * Fertigkeiten, wenn eines ihrer Merkmale frei ist. So zählen auch Freischaltungen über die Rückfallregel und über
 * Sammel-Schlüssel, ohne dass die Lektion die feinen Schlüssel anhaken muss. Satz-Fertigkeiten (ALE-103): angehakt (bzw.
 * Übergang) und ihre Formen frei.
 */
export function leitnerSkillUnlocked(key: LeitnerSkillKey, unlocked: Unlocked): boolean {
  if (isSentenceSkillKey(key)) return unlocked.skills.has(key) && sentenceFormsFree(key, unlocked);
  const skill = BY_KEY.get(key)!;
  if (skill.paradigms.length) return skill.paradigms.some((p) => unlocked.paradigms.has(p));
  return skill.features.some((f) => unlocked.features.has(f));
}

export function unlockedSkillsFor(lex: Pick<Lexeme, "paradigm">, keys: readonly FeatureKey[], unlocked: Unlocked): LeitnerSkillKey[] {
  return skillsFor(lex, keys).filter((k) => leitnerSkillUnlocked(k, unlocked));
}
