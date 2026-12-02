"use client";

import { Input } from "@/components/ui/input";
import { LANGUAGE_LABELS, WORD_TYPES, WORD_TYPE_LABELS, type Language, type VocabDraft, type WordType } from "@/lib/types";

/**
 * Bearbeitbare Form eines Entwurfs: Bedeutungen als ein Textfeld, getrennt durch Komma oder Semikolon.
 * Kommas in Klammern bleiben Teil der Bedeutung (siehe splitMeanings).
 */
export interface EditableVocab extends Omit<VocabDraft, "meanings"> {
  meanings: string;
}

export function toEditable(d: VocabDraft): EditableVocab {
  return { ...d, meanings: d.meanings.join(", ") };
}

export function emptyEditable(): EditableVocab {
  return {
    term: "",
    meanings: "",
    wordType: "other",
    stemForms: null,
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    example: null,
  };
}

/** Payload für die API (die Validierung macht der Server über parseVocabDraft). */
export function toPayload(v: EditableVocab) {
  const isVerb = v.wordType === "verb";
  const isNoun = v.wordType === "noun";
  return {
    term: v.term,
    meanings: v.meanings,
    wordType: v.wordType,
    example: v.example,
    stemForms: isVerb ? v.stemForms : null,
    genitive: isNoun ? v.genitive : null,
    genus: isNoun ? v.genus : null,
    irregular: isVerb && v.irregular,
    simplePast: isVerb && v.irregular ? v.simplePast : null,
    pastParticiple: isVerb && v.irregular ? v.pastParticiple : null,
  };
}

const selectClass = "h-9 rounded-md border bg-transparent px-2 text-sm";

export function VocabFields({
  value,
  language,
  onChange,
  idPrefix,
}: {
  value: EditableVocab;
  language: Language;
  onChange: (v: EditableVocab) => void;
  idPrefix: string;
}) {
  const set = <K extends keyof EditableVocab>(key: K, v: EditableVocab[K]) => onChange({ ...value, [key]: v });
  const text = (key: "stemForms" | "genitive" | "simplePast" | "pastParticiple" | "example") => ({
    value: value[key] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value || null),
  });

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Input
        aria-label={LANGUAGE_LABELS[language]}
        placeholder={LANGUAGE_LABELS[language]}
        value={value.term}
        onChange={(e) => set("term", e.target.value)}
        id={`${idPrefix}-term`}
      />
      <Input aria-label="Bedeutungen" placeholder="Bedeutungen (mit Komma trennen)" value={value.meanings} onChange={(e) => set("meanings", e.target.value)} />
      <select aria-label="Wortart" className={selectClass} value={value.wordType} onChange={(e) => set("wordType", e.target.value as WordType)}>
        {WORD_TYPES.map((t) => (
          <option key={t} value={t}>
            {WORD_TYPE_LABELS[t]}
          </option>
        ))}
      </select>

      {language === "latein" && value.wordType === "verb" && <Input aria-label="Stammformen" placeholder="Stammformen (ohne Begriff)" {...text("stemForms")} />}
      {language === "latein" && value.wordType === "noun" && (
        <div className="flex gap-2">
          <Input aria-label="Genitiv" placeholder="Genitiv" {...text("genitive")} />
          <select aria-label="Genus" className={selectClass} value={value.genus ?? ""} onChange={(e) => set("genus", (e.target.value || null) as EditableVocab["genus"])}>
            <option value="">–</option>
            <option value="m">m</option>
            <option value="f">f</option>
            <option value="n">n</option>
          </select>
        </div>
      )}
      {language === "franzoesisch" && value.wordType === "noun" && (
        <select aria-label="Genus" className={selectClass} value={value.genus ?? ""} onChange={(e) => set("genus", (e.target.value || null) as EditableVocab["genus"])}>
          <option value="">Genus –</option>
          <option value="m">m</option>
          <option value="f">f</option>
        </select>
      )}
      {language === "englisch" && value.wordType === "verb" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={value.irregular} onChange={(e) => set("irregular", e.target.checked)} />
          unregelmäßig
        </label>
      )}
      {language === "englisch" && value.wordType === "verb" && value.irregular && (
        <div className="flex gap-2 sm:col-span-2">
          <Input aria-label="Simple Past" placeholder="Simple Past" {...text("simplePast")} />
          <Input aria-label="Past Participle" placeholder="Past Participle" {...text("pastParticiple")} />
        </div>
      )}
      <Input aria-label="Beispiel" placeholder="Beispiel (optional)" className="sm:col-span-2" {...text("example")} />
    </div>
  );
}
