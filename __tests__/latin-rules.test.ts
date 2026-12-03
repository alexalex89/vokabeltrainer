import { describe, it, expect } from "vitest";
import { ALL_FEATURES, NOUN_KEYS, VERB_KEYS, type FeatureKey } from "@/lib/latin/forms";
import { LEITNER_SKILL_KEYS, SKILL_CATALOG } from "@/lib/latin/skills";
import { RULES, rulesFor } from "@/lib/latin/rules";

/** ALE-101: eigene, kurze Regeltexte pro Fertigkeit (keine Buchtexte). */
describe("RULES", () => {
  it("every Leitner skill has a rule; collective keys have none", () => {
    expect(Object.keys(RULES).sort()).toEqual([...LEITNER_SKILL_KEYS].sort());
    for (const k of LEITNER_SKILL_KEYS) expect(RULES[k].rule.length).toBeGreaterThan(20);
  });

  it("traps name only features that exist", () => {
    const all: readonly string[] = [...VERB_KEYS, ...NOUN_KEYS];
    for (const k of LEITNER_SKILL_KEYS) for (const t of RULES[k].traps) for (const f of t.requires) expect(all).toContain(f);
  });
});

describe("rulesFor", () => {
  it("lists title, rule and traps in catalog order", () => {
    const r = rulesFor(["subst.dekl-a", "subst.nom"], ALL_FEATURES);
    expect(r.map((x) => x.key)).toEqual(["subst.nom", "subst.dekl-a"]);
    expect(r[0].title).toBe(SKILL_CATALOG.find((s) => s.key === "subst.nom")!.label);
  });

  it("hides traps that need a locked feature (dative unlocked without nominative)", () => {
    const onlyDative = new Set<FeatureKey>(["dat.sg", "dat.pl"]);
    const withNom = new Set<FeatureKey>(["dat.sg", "dat.pl", "nom.sg", "nom.pl"]);
    const shown = (features: ReadonlySet<FeatureKey>) => rulesFor(["subst.dat"], features)[0].traps.join(" ");
    expect(RULES["subst.dat"].traps.some((t) => t.requires.includes("nom.pl"))).toBe(true);
    expect(shown(withNom)).toMatch(/Nom\. Pl\./);
    expect(shown(onlyDative)).not.toMatch(/Nom\. Pl\./);
  });

  it("rule and trap texts never mention a locked case", () => {
    const nomOnly = new Set<FeatureKey>(["nom.sg", "nom.pl"]);
    const text = rulesFor(["subst.nom", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons"], nomOnly)
      .flatMap((r) => [r.rule, ...r.traps])
      .join(" ");
    expect(text).not.toMatch(/Akk|Dat/);
  });
});
