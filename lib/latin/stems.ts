import { plain, type Flag, type Paradigm } from "@/lib/latin/forms";
import type { LatinVocab } from "@/lib/latin/classify";

/** Kopfwort und Stamm-Vorschlag (ALE-101); ohne Node-Module, damit die Admin-Vorschau sie im Browser nutzen kann. */

/** Kopfwort bis zum ersten Komma; dahinter steht ab Wortschatz 5 teils der Genitiv („arēna, -ae“). */
export function parseHeadword(term: string): { lemma: string; genitive: string | null } {
  const [head, ...rest] = term.split(",");
  const genitive = rest.join(",").trim();
  return { lemma: head.trim(), genitive: genitive || null };
}

/**
 * Stamm-Vorschlag, wenn der Admin ein unsicheres Wort bestätigt (ALE-101): aus einem ausgeschriebenen Genitiv, sonst aus
 * dem Kopfwort. null, wenn er sich nicht ableiten lässt (z. B. kons. Deklination ohne Genitiv) – dann gibt der Admin ihn ein.
 */
export function suggestStem(v: LatinVocab, paradigm: Paradigm, flags: readonly Flag[]): string | null {
  const head = parseHeadword(v.term);
  const lemma = plain(head.lemma);
  const cut = (ending: string) => (lemma.endsWith(ending) && lemma.length > ending.length ? lemma.slice(0, -ending.length) : null);
  switch (paradigm) {
    case "conj-a":
      return cut("are");
    case "conj-e":
    case "conj-kons":
    case "conj-kons-i":
      return cut("ere");
    case "conj-i":
      return cut("ire");
    case "esse":
      return lemma.endsWith("esse") ? lemma.slice(0, -4) : null;
    case "posse":
      return "";
  }
  const rawGenitive = v.genitive?.trim() || head.genitive;
  const genitive = rawGenitive ? plain(rawGenitive) : null;
  const fromGenitive = (ending: string) =>
    genitive && !/^[-–—]/.test(genitive) && genitive.endsWith(ending) && genitive.length > ending.length ? genitive.slice(0, -ending.length) : null;
  const plural = flags.includes("pluralOnly");
  switch (paradigm) {
    case "decl-a":
      return fromGenitive(plural ? "arum" : "ae") ?? cut(plural ? "ae" : "a");
    case "decl-o":
      if (plural) return fromGenitive("orum") ?? cut(flags.includes("neuter") ? "a" : "i");
      return fromGenitive("i") ?? cut("us") ?? cut("um") ?? (/(er|ir)$/.test(lemma) ? lemma : null);
    case "decl-kons":
      return plural ? (fromGenitive("um") ?? cut("es")) : fromGenitive("is");
  }
}
