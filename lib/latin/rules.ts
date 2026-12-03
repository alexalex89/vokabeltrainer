import type { FeatureKey } from "@/lib/latin/forms";
import { LEITNER_SKILL_KEYS, skillLabel, type LeitnerSkillKey } from "@/lib/latin/skills";

/**
 * Kurze Regeltexte und Fallen pro Fertigkeit fürs Nachschlagen (ALE-101). Selbst formuliert, mit eigenen Beispielwörtern –
 * keine Buchtexte. Regeln nennen nur, was die Fertigkeit selbst freischaltet; eine Falle, die ein anderes Merkmal braucht
 * (z. B. Nom. Pl. bei der Dativ-Falle), steht nur da, wenn alle `requires` frei sind.
 */

export interface Trap {
  text: string;
  /** Merkmale, die frei sein müssen, damit die Falle angezeigt wird. */
  requires: readonly FeatureKey[];
}

export interface Rule {
  rule: string;
  traps: readonly Trap[];
}

const trap = (text: string, ...requires: FeatureKey[]): Trap => ({ text, requires });

export const RULES: Record<LeitnerSkillKey, Rule> = {
  "subst.nom": {
    rule: "Der Nominativ ist der Fall des Subjekts: Wer oder was tut etwas? Er ist die Form, die im Wörterverzeichnis steht.",
    traps: [trap("Im Nom. Pl. sehen sich Endungen ähnlich: -ae (a-Dekl.), -i (o-Dekl.), -es (kons. Dekl.). Neutra enden im Nom. Pl. auf -a.", "nom.pl")],
  },
  "subst.akk": {
    rule: "Der Akkusativ ist meist das Objekt: Wen oder was? Sg.: -am, -um, -em; Pl.: -as, -os, -es.",
    traps: [
      trap("Bei Neutra sind Nom. und Akk. immer gleich (templum – templum, templa – templa). Dann entscheidet der Satz.", "nom.sg", "akk.sg"),
      trap("-es ist in der kons. Deklination Nom. Pl. oder Akk. Pl. (victores).", "nom.pl", "akk.pl"),
      trap("-um ist bei hortus der Akk. Sg., bei templum schon der Nom. Sg.", "nom.sg", "akk.sg"),
    ],
  },
  "subst.dat": {
    rule: "Der Dativ antwortet auf „wem?“ – oft die Person, der etwas gegeben oder gesagt wird. Sg.: -ae, -o, -i; Pl.: -is, -is, -ibus.",
    traps: [
      trap("-ae kann Dat. Sg. oder Nom. Pl. sein (amicae). Im Satz prüfen, ob das Wort Subjekt ist.", "nom.pl"),
      trap("-is ist bei a- und o-Deklination der Dat. Pl. – nicht verwechseln mit dem Verb (venis = du kommst).", "dat.pl", "2sg"),
      trap("-i ist in der kons. Deklination Dat. Sg., in der o-Deklination aber Nom. Pl. (domini).", "nom.pl"),
    ],
  },
  "subst.dekl-a": {
    rule: "Wörter der a-Deklination enden im Nom. Sg. auf -a; der Stamm ist das Wort ohne -a (amic-a). Die meisten sind feminin.",
    traps: [
      trap("Es gibt auch Männer auf -a (agricola, nauta): Sie werden genauso gebeugt, sind aber maskulin."),
      trap("Manche Wörter gibt es nur im Plural, z. B. divitiae (Reichtum).", "nom.pl"),
    ],
  },
  "subst.dekl-o": {
    rule: "Wörter der o-Deklination enden im Nom. Sg. auf -us (maskulin) oder -um (Neutrum); der Stamm ist das Wort ohne diese Endung (hort-us, templ-um).",
    traps: [
      trap("Wörter auf -er gehören oft auch dazu: puer behält das e, ager verliert es (agr-). Der Genitiv im Wörterverzeichnis zeigt den Stamm."),
      trap("Neutra enden im Plural auf -a – das ist kein a-Wort (templa).", "nom.pl"),
    ],
  },
  "subst.dekl-kons": {
    rule: "In der konsonantischen Deklination ist der Nom. Sg. oft verkürzt; den Stamm zeigt der Genitiv auf -is (rex, regis → reg-). Darum den Genitiv immer mitlernen.",
    traps: [trap("Der Nom. Sg. lässt den Stamm oft nicht erkennen: miles – milit-, corpus – corpor-. Ohne Genitiv ist man schnell falsch.")],
  },
  "verb.3p": {
    rule: "Die 3. Person: er, sie, es (Sg., Endung -t) und sie (Pl., Endung -nt). Das Subjekt kann im Verb stecken: ambulat = er/sie/es geht spazieren.",
    traps: [trap("-unt bzw. -iunt statt -nt bei kons. und i-Konjugation (currunt, audiunt).", "3pl")],
  },
  "verb.1-2p": {
    rule: "Personalendungen: -o/-m (ich), -s (du), -mus (wir), -tis (ihr). Ein eigenes Pronomen braucht man nicht: laudamus = wir loben.",
    traps: [
      trap("In der a-Konjugation verschmilzt das a in der 1. P. Sg.: laudo, nicht laudao.", "1sg"),
      trap("-is ist 2. P. Sg., -tis 2. P. Pl. – auf das t achten.", "2sg", "2pl"),
    ],
  },
  "verb.konj-a": {
    rule: "a-Konjugation: Infinitiv auf -are, Kennvokal a (voc-a-re). Der Stamm ist der Infinitiv ohne -are.",
    traps: [trap("Der Kennvokal a fehlt nur in der 1. P. Sg. (voco).", "1sg")],
  },
  "verb.konj-e": {
    rule: "e-Konjugation: Infinitiv auf -ēre mit langem e, Kennvokal e (mon-e-re). Das e bleibt in allen Formen.",
    traps: [trap("-ere mit kurzem e ist die konsonantische Konjugation (legere). Ohne Längenzeichen hilft die 1. P. Sg.: moneo, aber lego.", "1sg")],
  },
  "verb.konj-i": {
    rule: "i-Konjugation: Infinitiv auf -ire, Kennvokal i (aud-i-re).",
    traps: [trap("In der 3. P. Pl. steht -iunt (audiunt), nicht -int.", "3pl")],
  },
  "verb.konj-kons": {
    rule: "Konsonantische Konjugation: Infinitiv auf -ere mit kurzem e, der Stamm endet auf einen Konsonanten (leg-ere). Zwischen Stamm und Endung tritt ein Bindevokal (i, u).",
    traps: [trap("legit, legimus, legitis: das i ist Bindevokal, kein Kennvokal. In der 3. P. Pl. steht u: legunt.", "3sg", "1pl", "2pl", "3pl")],
  },
  "verb.konj-kons-i": {
    rule: "Konsonantische Konjugation mit i-Erweiterung: Infinitiv auf -ere wie bei der kons. Konjugation, aber in einigen Formen steht vor der Endung ein i (capiunt, aber legunt).",
    traps: [trap("Den Unterschied zur kons. Konjugation zeigt die 1. P. Sg.: capio, aber lego. Darum die 1. P. Sg. mitlernen.", "1sg")],
  },
  "verb.esse-posse": {
    rule: "esse (sein) und posse (können) sind unregelmäßig und müssen auswendig gelernt werden. posse ist pot- + esse; vor s wird pot- zu pos- (possum, aber potes).",
    traps: [
      trap("Komposita von esse wie adesse oder abesse setzen nur die Vorsilbe davor (adsum, abest)."),
      trap("est heißt „er/sie/es ist“, aber auch „es gibt“."),
    ],
  },
};

export interface RuleView {
  key: LeitnerSkillKey;
  title: string;
  rule: string;
  traps: string[];
}

/** Regeln der Fertigkeiten in Katalog-Reihenfolge; Fallen nur, wenn ihre Merkmale frei sind. */
export function rulesFor(skills: readonly LeitnerSkillKey[], features: ReadonlySet<FeatureKey>): RuleView[] {
  return LEITNER_SKILL_KEYS.filter((k) => skills.includes(k)).map((key) => ({
    key,
    title: skillLabel(key),
    rule: RULES[key].rule,
    traps: RULES[key].traps.filter((t) => t.requires.every((f) => features.has(f))).map((t) => t.text),
  }));
}
