import type { FeatureKey, Paradigm } from "@/lib/latin/forms";
import { LEITNER_SKILL_KEYS, skillLabel, type LeitnerSkillKey, type Unlocked } from "@/lib/latin/skills";

/**
 * Kurze Regeltexte, Endungen und Fallen pro Fertigkeit fürs Nachschlagen (ALE-101). Selbst formuliert, mit eigenen
 * Beispielwörtern – keine Buchtexte. Der Regelsatz selbst nennt weder Endungen anderer Wortarten noch andere Kasus bzw.
 * Personen. Alles, was mehr voraussetzt (z. B. Nom. Pl. bei der Dativ-Falle oder die Endung der kons. Deklination), steht
 * in einem Zusatz mit Bedingung: alle `requires`-Merkmale und alle `paradigms` frei.
 */

export interface Addition {
  text: string;
  /** Merkmale, die alle frei sein müssen. */
  requires: readonly FeatureKey[];
  /** Wortarten, die alle frei sein müssen, weil der Text sie nennt. */
  paradigms: readonly Paradigm[];
}

export interface Rule {
  rule: string;
  /** Endungen bzw. Formen je Wortart. */
  notes: readonly Addition[];
  traps: readonly Addition[];
}

type Condition = { requires?: FeatureKey[]; paradigms?: Paradigm[] };
const add = (text: string, c: Condition = {}): Addition => ({ text, requires: c.requires ?? [], paradigms: c.paradigms ?? [] });

const A: Paradigm[] = ["decl-a"];
const O: Paradigm[] = ["decl-o"];
const K: Paradigm[] = ["decl-kons"];

export const RULES: Record<LeitnerSkillKey, Rule> = {
  "subst.nom": {
    rule: "Der Nominativ ist der Fall des Subjekts: Wer oder was tut etwas? Im Singular ist er die Form, die im Wörterverzeichnis steht.",
    notes: [
      add("a-Deklination: Nom. Pl. auf -ae (amicae).", { requires: ["nom.pl"], paradigms: A }),
      add("o-Deklination: Nom. Pl. auf -i (horti), Neutra auf -a (templa).", { requires: ["nom.pl"], paradigms: O }),
      add("kons. Deklination: Nom. Pl. auf -es (victores), Neutra auf -a.", { requires: ["nom.pl"], paradigms: K }),
    ],
    traps: [add("Neutra enden im Nom. Pl. auf -a – das sieht aus wie ein a-Wort im Singular (templa).", { requires: ["nom.pl"], paradigms: O })],
  },
  "subst.akk": {
    rule: "Der Akkusativ ist meist das Objekt: Wen oder was?",
    notes: [
      add("a-Deklination: Sg. -am, Pl. -as (amicam, amicas).", { paradigms: A }),
      add("o-Deklination: Sg. -um, Pl. -os (hortum, hortos).", { paradigms: O }),
      add("kons. Deklination: Sg. -em, Pl. -es (victorem, victores).", { paradigms: K }),
    ],
    traps: [
      add("Bei Neutra sind Nom. und Akk. immer gleich (templum – templum, templa – templa). Dann entscheidet der Satz.", { requires: ["nom.sg", "akk.sg"], paradigms: O }),
      add("-es ist in der kons. Deklination Nom. Pl. oder Akk. Pl. (victores).", { requires: ["nom.pl", "akk.pl"], paradigms: K }),
      add("-um ist bei hortus der Akk. Sg., bei templum schon der Nom. Sg.", { requires: ["nom.sg", "akk.sg"], paradigms: O }),
    ],
  },
  "subst.dat": {
    rule: "Der Dativ antwortet auf „wem?“ – oft die Person, der etwas gegeben oder gesagt wird.",
    notes: [
      add("a-Deklination: Sg. -ae, Pl. -is (amicae, amicis).", { paradigms: A }),
      add("o-Deklination: Sg. -o, Pl. -is (horto, hortis).", { paradigms: O }),
      add("kons. Deklination: Sg. -i, Pl. -ibus (victori, victoribus).", { paradigms: K }),
    ],
    traps: [
      add("-ae kann Dat. Sg. oder Nom. Pl. sein (amicae). Im Satz prüfen, ob das Wort Subjekt ist.", { requires: ["nom.pl"], paradigms: A }),
      add("-is ist bei a- und o-Deklination der Dat. Pl. – nicht verwechseln mit dem Verb (venis = du kommst).", { requires: ["dat.pl", "2sg"], paradigms: ["decl-a", "decl-o"] }),
      add("-i ist in der kons. Deklination Dat. Sg., in der o-Deklination aber Nom. Pl. (domini).", { requires: ["nom.pl"], paradigms: ["decl-kons", "decl-o"] }),
    ],
  },
  "subst.dekl-a": {
    rule: "Wörter der a-Deklination enden im Nom. Sg. auf -a; der Stamm ist das Wort ohne -a (amic-a). Die meisten sind feminin.",
    notes: [],
    traps: [
      add("Es gibt auch Männer auf -a (agricola, nauta): Sie werden genauso gebeugt, sind aber maskulin."),
      add("Manche Wörter gibt es nur im Plural, z. B. divitiae (Reichtum).", { requires: ["nom.pl"] }),
    ],
  },
  "subst.dekl-o": {
    rule: "Wörter der o-Deklination enden im Nom. Sg. auf -us (maskulin) oder -um (Neutrum); der Stamm ist das Wort ohne diese Endung (hort-us, templ-um).",
    notes: [],
    traps: [
      add("Wörter auf -er gehören oft auch dazu: puer behält das e, ager verliert es (agr-). Der Genitiv im Wörterverzeichnis zeigt den Stamm."),
      add("Neutra enden im Plural auf -a – das ist kein a-Wort (templa).", { requires: ["nom.pl"] }),
    ],
  },
  "subst.dekl-kons": {
    rule: "In der konsonantischen Deklination ist der Nom. Sg. oft verkürzt; den Stamm zeigt der Genitiv auf -is (rex, regis → reg-). Darum den Genitiv immer mitlernen.",
    notes: [],
    traps: [add("Der Nom. Sg. lässt den Stamm oft nicht erkennen: miles – milit-, corpus – corpor-. Ohne Genitiv ist man schnell falsch.")],
  },
  "verb.3p": {
    rule: "Die 3. Person: er, sie, es (Sg., Endung -t) und sie (Pl., Endung -nt). Das Subjekt kann im Verb stecken: ambulat = er/sie/es geht spazieren.",
    notes: [],
    traps: [
      add("In der kons. Konjugation heißt es -unt statt -nt (currunt).", { requires: ["3pl"], paradigms: ["conj-kons"] }),
      add("In der i-Konjugation heißt es -iunt (audiunt).", { requires: ["3pl"], paradigms: ["conj-i"] }),
    ],
  },
  "verb.1-2p": {
    rule: "Personalendungen: -o (ich), -s (du), -mus (wir), -tis (ihr). Ein eigenes Pronomen braucht man nicht: laudamus = wir loben.",
    notes: [],
    traps: [
      add("In der a-Konjugation verschmilzt das a in der 1. P. Sg.: laudo, nicht laudao.", { requires: ["1sg"], paradigms: ["conj-a"] }),
      add("-s ist 2. P. Sg., -tis 2. P. Pl. – auf das t achten.", { requires: ["2sg", "2pl"] }),
    ],
  },
  "verb.konj-a": {
    rule: "a-Konjugation: Infinitiv auf -are, Kennvokal a (voc-a-re). Der Stamm ist der Infinitiv ohne -are.",
    notes: [],
    traps: [add("Der Kennvokal a fehlt nur in der 1. P. Sg. (voco).", { requires: ["1sg"] })],
  },
  "verb.konj-e": {
    rule: "e-Konjugation: Infinitiv auf -ēre mit langem e, Kennvokal e (mon-e-re). Das e bleibt in allen Formen.",
    notes: [],
    traps: [add("-ere mit kurzem e ist die konsonantische Konjugation (legere). Ohne Längenzeichen hilft die 1. P. Sg.: moneo, aber lego.", { requires: ["1sg"], paradigms: ["conj-kons"] })],
  },
  "verb.konj-i": {
    rule: "i-Konjugation: Infinitiv auf -ire, Kennvokal i (aud-i-re).",
    notes: [],
    traps: [add("In der 3. P. Pl. steht -iunt (audiunt), nicht -int.", { requires: ["3pl"] })],
  },
  "verb.konj-kons": {
    rule: "Konsonantische Konjugation: Infinitiv auf -ere mit kurzem e, der Stamm endet auf einen Konsonanten (leg-ere). Zwischen Stamm und Endung tritt ein Bindevokal.",
    notes: [],
    traps: [add("legit, legimus, legitis: das i ist Bindevokal, kein Kennvokal. In der 3. P. Pl. steht u: legunt.", { requires: ["3sg", "1pl", "2pl", "3pl"] })],
  },
  "verb.konj-kons-i": {
    rule: "Konsonantische Konjugation mit i-Erweiterung: Infinitiv auf -ere wie bei der kons. Konjugation, aber in einigen Formen steht vor der Endung ein i.",
    notes: [add("3. P. Pl. mit i: capiunt.", { requires: ["3pl"] })],
    traps: [add("Den Unterschied zur kons. Konjugation zeigt die 1. P. Sg.: capio, aber lego. Darum die 1. P. Sg. mitlernen.", { requires: ["1sg"], paradigms: ["conj-kons"] })],
  },
  "verb.esse-posse": {
    rule: "esse (sein) und posse (können) sind unregelmäßig und müssen auswendig gelernt werden. posse ist pot- + esse; vor s wird pot- zu pos- (possum, aber potes).",
    notes: [],
    traps: [add("Komposita von esse wie adesse oder abesse setzen nur die Vorsilbe davor (adsum, abest)."), add("est heißt „er/sie/es ist“, aber auch „es gibt“.")],
  },
  // ALE-103: Satzlehre
  "satz.subjekt-praedikat": {
    rule: "Das Prädikat sagt, was geschieht – im Satz ist es das Verb. Das Subjekt antwortet auf „Wer oder was?“ und steht im Nominativ. Das Prädikat richtet sich im Numerus nach dem Subjekt (Kongruenz): Subjekt im Singular, Prädikat im Singular.",
    notes: [
      add("Beispiel: amica ridet – amicae rident.", { requires: ["nom.sg", "nom.pl", "3sg", "3pl"], paradigms: ["decl-a", "conj-e"] }),
      add("Die Wortstellung ist frei: Das Prädikat steht oft am Ende, aber nicht immer. Darum zuerst das Verb suchen."),
    ],
    traps: [
      add("-ae kann Nom. Pl. oder Dat. Sg. sein. Subjekt ist es nur als Nom. Pl. – dann steht das Prädikat im Plural.", { requires: ["nom.pl", "dat.sg"], paradigms: A }),
      add("Bei Neutra sehen Nom. und Akk. gleich aus (templum). Ist schon ein anderes Wort Subjekt, ist das Neutrum das Objekt.", { requires: ["nom.sg", "akk.sg"], paradigms: O }),
    ],
  },
  "satz.akk-objekt": {
    rule: "Das Akkusativ-Objekt antwortet auf „Wen oder was?“ und hängt vom Prädikat ab. Es steht im Akkusativ.",
    notes: [add("Beispiel: amica hortum videt – die Freundin sieht den Garten.", { requires: ["nom.sg", "akk.sg", "3sg"], paradigms: ["decl-a", "decl-o", "conj-e"] })],
    traps: [
      add("-es kann Nom. Pl. oder Akk. Pl. sein (victores). Gibt es schon ein Subjekt, ist es das Objekt.", { requires: ["nom.pl", "akk.pl"], paradigms: K }),
      add("Neutra haben im Nom. und Akk. dieselbe Form (templum, templa). Dann entscheidet der Satz: Ein Subjekt gibt es nur einmal.", { requires: ["nom.sg", "akk.sg"], paradigms: O }),
    ],
  },
  "satz.dat-objekt": {
    rule: "Das Dativ-Objekt antwortet auf „Wem?“ – oft die Person, der etwas gegeben, gesagt oder geholfen wird. Es steht im Dativ.",
    notes: [add("Beispiel: amico placet – es gefällt dem Freund.", { requires: ["dat.sg", "3sg"], paradigms: ["decl-o", "conj-e"] })],
    traps: [
      add("-ae ist Dat. Sg. oder Nom. Pl. (amicae). Steht das Prädikat im Singular oder gibt es schon ein Subjekt, ist es der Dativ. Vorsicht: Im Lateinischen kann das Subjekt auch fehlen – dann kann amicae auch beim Plural Dativ sein.", { requires: ["nom.pl", "3sg"], paradigms: A }),
      add("-is ist bei a- und o-Deklination Dat. Pl. (amicis, hortis).", { requires: ["dat.pl"], paradigms: ["decl-a", "decl-o"] }),
    ],
  },
};

export interface RuleView {
  key: LeitnerSkillKey;
  title: string;
  rule: string;
  notes: string[];
  traps: string[];
}

const shown = (a: Addition, unlocked: Pick<Unlocked, "features" | "paradigms">) =>
  a.requires.every((f) => unlocked.features.has(f)) && a.paradigms.every((p) => unlocked.paradigms.has(p));

/** Regeln der Fertigkeiten in Katalog-Reihenfolge; Endungen und Fallen nur, wenn ihre Bedingung erfüllt ist. */
export function rulesFor(skills: readonly LeitnerSkillKey[], unlocked: Pick<Unlocked, "features" | "paradigms">): RuleView[] {
  return LEITNER_SKILL_KEYS.filter((k) => skills.includes(k)).map((key) => ({
    key,
    title: skillLabel(key),
    rule: RULES[key].rule,
    notes: RULES[key].notes.filter((a) => shown(a, unlocked)).map((a) => a.text),
    traps: RULES[key].traps.filter((a) => shown(a, unlocked)).map((a) => a.text),
  }));
}
