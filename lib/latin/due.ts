import { describe, formOf, isNounKey, type FeatureKey, type Lexeme } from "@/lib/latin/forms";
import { ERROR_WINDOW_DAYS, isDue } from "@/lib/leitner";
import { LEITNER_SKILL_KEYS, leitnerSkillUnlocked, unlockedSkillsFor, type LeitnerSkillKey, type Unlocked } from "@/lib/latin/skills";
import { NEW_PROGRESS, type GrammarMode, type GrammarProgressState } from "@/lib/latin/progress";
import { ROUND_SIZE, chipsFor, knownKeys, pick, type Rng, type Task, type TaskEntry, type TopicSkill } from "@/lib/latin/tasks";

/**
 * „Fällige Grammatik“ (ALE-101): eine Runde aus fälligen bzw. schwachen Fertigkeiten (Fertigkeit × Modus), nur aus
 * freigeschalteter Grammatik. Erkennen → Bestimmen, Bilden → Bilden. Die Formenkette bleibt der Themenwahl
 * vorbehalten, weil ihre Schritte andere Fertigkeiten treffen als die gewählte.
 */

export interface ProgressRow extends GrammarProgressState {
  skillKey: string;
  mode: string;
}

export const progressKey = (skill: string, mode: string) => `${skill}|${mode}`;

export interface DueUnit {
  skill: LeitnerSkillKey;
  mode: GrammarMode;
  state: GrammarProgressState;
  due: boolean;
  weak: boolean;
}

interface Pair {
  entry: TaskEntry;
  key: FeatureKey;
  /** Freigeschaltete Fertigkeiten, die eine Aufgabe zu diesem Merkmal trifft. */
  skills: LeitnerSkillKey[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Ab diesem Fach in Erkennen ist Bilden derselben Fertigkeit frei. */
export const BUILD_FROM_BOX = 2;

/** Themen-Schlüssel einer Aufgabe, damit /api/grammar/answer sie wie eine Themen-Aufgabe prüft und protokolliert. */
export function topicSkillFor(lex: Lexeme, key: FeatureKey): TopicSkill {
  if (lex.paradigm === "esse" || lex.paradigm === "posse") return "verb.esse-posse";
  if (!isNounKey(key)) return "verb.praesens";
  return key.startsWith("dat.") ? "subst.dat" : "subst.nom-akk";
}

function pairsOf(entries: readonly TaskEntry[], unlocked: Unlocked): Pair[] {
  return entries.flatMap((entry) => knownKeys(entry.lexeme, unlocked).map((key) => ({ entry, key, skills: unlockedSkillsFor(entry.lexeme, [key], unlocked) })));
}

function errorRate(s: GrammarProgressState): number {
  const total = s.correctCount + s.wrongCount;
  return total ? s.wrongCount / total : 0;
}

interface Units {
  /** Alle Einheiten mit mindestens einer möglichen Aufgabe, in Katalog-Reihenfolge (erkennen vor bilden). */
  all: DueUnit[];
  /** Fällige: Fach aufsteigend, dann Fehlerquote absteigend, dann am längsten nicht bewertet; Gleichstand zufällig. */
  due: DueUnit[];
  /** Nicht fällig, aber mit einem Fehler in den letzten ERROR_WINDOW_DAYS Tagen; jüngster Fehler zuerst. */
  weak: DueUnit[];
}

interface UnitsWithPairs extends Units {
  pairs: Map<string, Pair[]>;
}

function collectUnits(entries: readonly TaskEntry[], unlocked: Unlocked, progress: ReadonlyMap<string, GrammarProgressState>, now: Date, rng: Rng): UnitsWithPairs {
  const stateOf = (skill: string, mode: GrammarMode) => progress.get(progressKey(skill, mode)) ?? NEW_PROGRESS;
  const canBuild = (skill: LeitnerSkillKey) => stateOf(skill, "erkennen").box >= BUILD_FROM_BOX;
  const allPairs = pairsOf(entries, unlocked);
  const pairs = new Map<string, Pair[]>();
  const all: DueUnit[] = [];

  for (const skill of LEITNER_SKILL_KEYS) {
    if (!leitnerSkillUnlocked(skill, unlocked)) continue;
    const mine = allPairs.filter((p) => p.skills.includes(skill));
    // Bilden: nur, wenn Erkennen dieser und jeder weiteren getroffenen Fertigkeit mindestens Fach 2 ist
    const byMode: [GrammarMode, Pair[]][] = [
      ["erkennen", mine],
      ["bilden", canBuild(skill) ? mine.filter((p) => p.skills.every(canBuild)) : []],
    ];
    for (const [mode, list] of byMode) {
      if (!list.length) continue;
      const state = stateOf(skill, mode);
      const due = isDue(state, now);
      const weak = !due && state.lastWrongAt !== null && now.getTime() - state.lastWrongAt.getTime() < ERROR_WINDOW_DAYS * DAY_MS;
      pairs.set(progressKey(skill, mode), list);
      all.push({ skill, mode, state, due, weak });
    }
  }

  const tieBreak = new Map(all.map((u) => [u, rng()]));
  const asked = (u: DueUnit) => u.state.lastAskedAt?.getTime() ?? -Infinity;
  const due = all
    .filter((u) => u.due)
    .sort((a, b) => a.state.box - b.state.box || errorRate(b.state) - errorRate(a.state) || asked(a) - asked(b) || tieBreak.get(a)! - tieBreak.get(b)!);
  const weak = all.filter((u) => u.weak).sort((a, b) => b.state.lastWrongAt!.getTime() - a.state.lastWrongAt!.getTime());
  return { all, due, weak, pairs };
}

export function dueUnits(entries: readonly TaskEntry[], unlocked: Unlocked, progress: ReadonlyMap<string, GrammarProgressState>, now: Date, rng: Rng = Math.random): Units {
  const { all, due, weak } = collectUnits(entries, unlocked, progress, now, rng);
  return { all, due, weak };
}

export interface DueRound {
  tasks: Task[];
  units: DueUnit[];
  /** Warum die Runde leer ist: keine übbare Grammatik oder gerade nichts fällig bzw. schwach. */
  reason?: "no-words" | "nothing-due";
}

/**
 * Eine Runde: fällige Einheiten zuerst; sind es weniger als `count`, kommen schwache dazu. Die Aufgaben gehen reihum
 * über die gewählten Einheiten, bis `count` erreicht ist.
 */
export function buildDueRound(
  entries: readonly TaskEntry[],
  unlocked: Unlocked,
  progress: ReadonlyMap<string, GrammarProgressState>,
  now: Date,
  rng: Rng = Math.random,
  count = ROUND_SIZE,
): DueRound {
  const { all, due, weak, pairs } = collectUnits(entries, unlocked, progress, now, rng);
  if (!all.length) return { tasks: [], units: [], reason: "no-words" };
  const units = due.slice(0, count);
  if (units.length < count) units.push(...weak.slice(0, count - units.length));
  if (!units.length) return { tasks: [], units: [], reason: "nothing-due" };

  const tasks: Task[] = [];
  for (let i = 0; tasks.length < count; i++) {
    const unit = units[i % units.length];
    const { entry, key } = pick(pairs.get(progressKey(unit.skill, unit.mode))!, rng);
    const lex = entry.lexeme;
    const base = { id: String(tasks.length + 1), vocabId: lex.vocabId, skillKey: topicSkillFor(lex, key), word: entry.word };
    tasks.push(
      unit.mode === "erkennen"
        ? { ...base, type: "identify", form: formOf(lex, key)!, key, chips: chipsFor(lex, unlocked) }
        : { ...base, type: "build", key, label: describe(key) },
    );
  }
  return { tasks, units };
}
