import { createHash } from "crypto";
import { normalize } from "@/lib/grading";
import { plain, type Flag, type Paradigm } from "@/lib/latin/forms";

/**
 * Klassifikation einer Latein-Vokabel (ALE-99) aus den gespeicherten Feldern. Ergebnis:
 * - "ok": Paradigma und Stamm eindeutig, das Wort kommt in Übungen.
 * - "unsure": Regeln greifen nicht sicher (z. B. Genitiv fehlt), mit Grund für die Admin-Liste.
 * - "excluded": gehört nicht in den Formentrainer (sonstige Wortart, mehrere Wörter, Eigenname, keine Lernform).
 *
 * Längenzeichen werden nur geprüft, wo die Regel sie braucht (-ēre, -ēs); sonst wird ohne sie verglichen.
 *
 * Bekannte Grenzen der Regeln ohne Genitiv (so im Issue festgelegt): „-us + m“ gilt als o-Deklination, trifft also auch
 * die u-Deklination (exercitus); „-ēs“ gilt als Pluralwort, trifft also auch Wörter wie nūbēs. Ein ausgeschriebener
 * Genitiv korrigiert das (exercitūs → unsicher, nūbis → kons. Deklination).
 */

/**
 * Bei Regeländerungen erhöhen: Zeilen mit Quelle "auto" werden dann neu klassifiziert. Achtung für später (Bestätigen
 * durch den Admin): Die Version steckt im Fingerabdruck, ein Erhöhen setzt dann auch bestätigte Zeilen auf „unsicher“.
 */
export const CLASSIFIER_VERSION = 1;

export interface LatinVocab {
  term: string;
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  wordType: string;
}

export type Classification =
  | { status: "ok"; paradigm: Paradigm; stem: string; flags: Flag[] }
  | { status: "unsure" | "excluded"; reason: string };

export const REASONS = {
  other: "Sonstige Wortart",
  multiWord: "Ausdruck aus mehreren Wörtern",
  properName: "Eigenname",
  noLearningForm: "Keine Lernform (1. oder 3. P. Sg.) eingetragen",
  badLearningForm: "Lernform ist kein einzelnes Wort",
  noInfinitive: "Begriff ist kein Infinitiv",
  formMismatch: "Lernform passt nicht zum Infinitiv",
  konsOrKonsI: "Konsonantische Konjugation mit oder ohne i-Erweiterung? Bitte 1. P. Sg. eintragen",
  longEKons: "-ēre passt nicht zu dieser Lernform",
  esseCompound: "Kompositum von esse: bitte 1. P. Sg. eintragen bzw. Lautänderung (prōsum)",
  irregular: "Unregelmäßiges Verb (noch nicht im Formentrainer)",
  unknownVerb: "Lernform nicht erkannt",
  genusMissing: "Genus fehlt",
  genitiveMissing: "Genitiv fehlt",
  genitiveAbbreviated: "Genitiv abgekürzt, bitte ausschreiben",
  genitiveMismatch: "Genitiv passt nicht zum Wort",
  eDeclension: "e-Deklination (noch nicht im Formentrainer)",
  iStem: "Neutrum mit i-Stamm (noch nicht im Formentrainer)",
  usNeuter: "Neutrum auf -us: Genitiv fehlt",
} as const;

const unsure = (reason: string): Classification => ({ status: "unsure", reason });
const excluded = (reason: string): Classification => ({ status: "excluded", reason });
const ok = (paradigm: Paradigm, stem: string, flags: Flag[] = []): Classification => ({ status: "ok", paradigm, stem, flags });

/** Kopfwort bis zum ersten Komma; dahinter steht ab Wortschatz 5 teils der Genitiv („arēna, -ae“). */
export function parseHeadword(term: string): { lemma: string; genitive: string | null } {
  const [head, ...rest] = term.split(",");
  const genitive = rest.join(",").trim();
  return { lemma: head.trim(), genitive: genitive || null };
}

/** NFC und klein, mit Längenzeichen (für die Regeln, die sie brauchen). */
function lowerNfc(s: string): string {
  return normalize(s.normalize("NFC"));
}

export function classifyLatin(v: LatinVocab): Classification {
  if (v.wordType !== "verb" && v.wordType !== "noun") return excluded(REASONS.other);
  const head = parseHeadword(v.term);
  if (!head.lemma) return excluded(REASONS.noInfinitive);
  if (/\s/.test(head.lemma)) return excluded(REASONS.multiWord);
  if (head.lemma !== head.lemma.toLocaleLowerCase("de-DE")) return excluded(REASONS.properName);
  return v.wordType === "verb" ? classifyVerb(head.lemma, v.stemForms) : classifyNoun(head.lemma, v.genitive?.trim() || head.genitive, v.genus);
}

function classifyVerb(lemma: string, stemForms: string | null): Classification {
  const learning = stemForms?.split(",")[0]?.trim() ?? "";
  if (!learning) return excluded(REASONS.noLearningForm);
  if (!/^\p{L}+$/u.test(learning.normalize("NFC"))) return excluded(REASONS.badLearningForm);

  const inf = plain(lemma);
  const form = plain(learning);

  // Lernform 1. P. Sg. (sum, possum) oder – wie in Wortschatz 1 – 3. P. Sg. (est, potest)
  if (inf === "posse" && (form === "possum" || form === "potest")) return ok("posse", "");
  if (inf.endsWith("esse") && (form.endsWith("sum") || form.endsWith("est"))) {
    const prefix = inf.slice(0, -4);
    if (form === prefix + "sum") return ok("esse", prefix);
    // An der 3. P. Sg. ist eine Lautänderung nicht erkennbar (prōdest, aber prōsum): nur esse selbst
    if (form === "est" && prefix === "") return ok("esse", "");
    return unsure(REASONS.esseCompound);
  }
  // īre/adīre (eō), ferre, velle …: Infinitiv, aber unregelmäßig
  if (inf === "ire" || (inf.endsWith("ire") && form.endsWith("eo")) || /(rre|lle)$/.test(inf)) return unsure(REASONS.irregular);
  if (!/(are|ere|ire)$/.test(inf)) return excluded(REASONS.noInfinitive);

  const base = inf.slice(0, -3);
  const ending = inf.slice(-3);
  const longE = lowerNfc(lemma).endsWith("ēre");

  // 1. P. Sg. (ab Wortschatz 2)
  if (form.endsWith("o")) {
    if (ending === "are") return form === base + "o" ? ok("conj-a", base) : unsure(REASONS.formMismatch);
    if (ending === "ire") return form === base + "io" ? ok("conj-i", base) : unsure(REASONS.formMismatch);
    if (form === base + "eo") return ok("conj-e", base);
    if (form === base + "io") return longE ? unsure(REASONS.longEKons) : ok("conj-kons-i", base);
    if (form === base + "o") return longE ? unsure(REASONS.longEKons) : ok("conj-kons", base);
    return unsure(REASONS.formMismatch);
  }
  // 3. P. Sg. (Wortschatz 1)
  if (form.endsWith("t")) {
    if (ending === "are") return form === base + "at" ? ok("conj-a", base) : unsure(REASONS.formMismatch);
    if (ending === "ire") return form === base + "it" ? ok("conj-i", base) : unsure(REASONS.formMismatch);
    if (form === base + "et") return ok("conj-e", base);
    if (form === base + "it") return unsure(REASONS.konsOrKonsI);
    return unsure(REASONS.formMismatch);
  }
  return unsure(REASONS.unknownVerb);
}

/** Genitiv voll ausschreiben; nur „-ae“ und „-ī“ (bei -us/-um) lassen sich sicher auflösen. */
function expandGenitive(lemma: string, genitive: string): string | null {
  const g = plain(genitive);
  if (!/^[-–—]/.test(g)) return g;
  const ending = g.replace(/^[-–—]+\s*/, "");
  if (ending === "ae" && lemma.endsWith("a")) return lemma.slice(0, -1) + "ae";
  if (ending === "i" && /(us|um)$/.test(lemma)) return lemma.slice(0, -2) + "i";
  return null;
}

function classifyNoun(rawLemma: string, rawGenitive: string | null, rawGenus: string | null): Classification {
  const lemma = plain(rawLemma);
  const genus = rawGenus?.trim().charAt(0).toLowerCase() || null;
  if (rawGenitive) {
    const genitive = expandGenitive(lemma, rawGenitive);
    if (genitive === null) return unsure(REASONS.genitiveAbbreviated);
    return classifyWithGenitive(lemma, genitive, genus);
  }
  if (!genus) return unsure(REASONS.genusMissing);

  if (lemma.endsWith("ae")) return genus === "f" ? ok("decl-a", lemma.slice(0, -2), ["pluralOnly"]) : unsure(REASONS.genitiveMissing);
  if (lemma.endsWith("a")) return genus === "f" ? ok("decl-a", lemma.slice(0, -1)) : unsure(REASONS.genitiveMissing);
  if (lemma.endsWith("us")) {
    if (genus === "m") return ok("decl-o", lemma.slice(0, -2));
    return unsure(genus === "n" ? REASONS.usNeuter : REASONS.genitiveMissing);
  }
  if (lemma.endsWith("um")) return genus === "n" ? ok("decl-o", lemma.slice(0, -2), ["neuter"]) : unsure(REASONS.genitiveMissing);
  if (lemma.endsWith("i")) return genus === "m" ? ok("decl-o", lemma.slice(0, -1), ["pluralOnly"]) : unsure(REASONS.genitiveMissing);
  // Pluralwort der kons. Deklination nur mit Längenzeichen (-ēs); -es ohne ist mehrdeutig
  if (lowerNfc(rawLemma).endsWith("ēs") && (genus === "m" || genus === "f")) return ok("decl-kons", lemma.slice(0, -2), ["pluralOnly"]);
  return unsure(REASONS.genitiveMissing);
}

function classifyWithGenitive(lemma: string, genitive: string, genus: string | null): Classification {
  if (/\s/.test(genitive)) return unsure(REASONS.genitiveMismatch);

  // Pluralwörter mit Genitiv Plural (kons. zuerst: maiōrēs, maiōrum endet auch auf -orum)
  if (genitive.endsWith("um") && lemma.endsWith("es")) {
    const stem = genitive.slice(0, -2);
    return lemma === stem + "es" ? ok("decl-kons", stem, ["pluralOnly"]) : unsure(REASONS.genitiveMismatch);
  }
  if (genitive.endsWith("arum")) {
    const stem = genitive.slice(0, -4);
    return lemma === stem + "ae" ? ok("decl-a", stem, ["pluralOnly"]) : unsure(REASONS.genitiveMismatch);
  }
  if (genitive.endsWith("orum")) {
    const stem = genitive.slice(0, -4);
    if (lemma === stem + "i") return ok("decl-o", stem, ["pluralOnly"]);
    if (lemma === stem + "a") return ok("decl-o", stem, ["neuter", "pluralOnly"]);
    return unsure(REASONS.genitiveMismatch);
  }

  if (genitive.endsWith("ae")) {
    const stem = genitive.slice(0, -2);
    return lemma === stem + "a" ? ok("decl-a", stem) : unsure(REASONS.genitiveMismatch);
  }
  // e-Deklination (rēs, reī; diēs, diēī) – nicht deus, deī (o-Deklination)
  if (genitive.endsWith("ei") && lemma.endsWith("es")) return unsure(REASONS.eDeclension);
  if (genitive.endsWith("i")) {
    if (/(us|um)$/.test(lemma)) {
      const stem = lemma.slice(0, -2);
      // fīlius, fīlī: Genitiv zusammengezogen
      if (genitive !== stem + "i" && !(stem.endsWith("i") && genitive === stem)) return unsure(REASONS.genitiveMismatch);
      return lemma.endsWith("um") ? ok("decl-o", stem, ["neuter"]) : ok("decl-o", stem);
    }
    if (/(er|ir)$/.test(lemma)) {
      const stem = genitive.slice(0, -1);
      // puer, puerī (Stamm = Lemma) oder magister, magistrī (e fällt aus)
      return stem.startsWith(lemma.slice(0, -2)) && stem.length >= lemma.length - 1 ? ok("decl-o", stem) : unsure(REASONS.genitiveMismatch);
    }
    return unsure(REASONS.genitiveMismatch);
  }
  if (genitive.endsWith("is")) {
    if (!genus) return unsure(REASONS.genusMissing);
    const stem = genitive.slice(0, -2);
    if (!stem || stem[0] !== lemma[0]) return unsure(REASONS.genitiveMismatch);
    if (genus === "n") return /(e|al|ar)$/.test(lemma) ? unsure(REASONS.iStem) : ok("decl-kons", stem, ["neuter"]);
    return ok("decl-kons", stem);
  }
  return unsure(REASONS.genitiveMismatch);
}

/** Fingerabdruck der Felder, aus denen klassifiziert wird, plus Regelversion. */
export function fingerprint(v: LatinVocab): string {
  const data = JSON.stringify([CLASSIFIER_VERSION, v.term, v.genitive, v.stemForms, v.genus, v.wordType]);
  return createHash("sha256").update(data).digest("hex").slice(0, 32);
}
