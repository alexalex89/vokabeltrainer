import { describe, it, expect } from "vitest";
import { NOUN_KEYS, VERB_KEYS, NOUN_PARADIGMS, VERB_PARADIGMS, type FeatureKey, type Paradigm } from "@/lib/latin/forms";
import { ALL_UNLOCKED, LEITNER_SKILL_KEYS, SKILL_CATALOG, unlockedFrom } from "@/lib/latin/skills";
import { RULES, rulesFor } from "@/lib/latin/rules";

/** ALE-101: eigene, kurze Regeltexte pro Fertigkeit (keine Buchtexte). */
const lessons = (...lists: string[][]) => unlockedFrom(lists.map((skills) => ({ skills })));
const text = (views: ReturnType<typeof rulesFor>) => views.flatMap((r) => [r.rule, ...r.notes, ...r.traps]).join(" ");

describe("RULES", () => {
  it("every Leitner skill has a rule; collective keys have none", () => {
    expect(Object.keys(RULES).sort()).toEqual([...LEITNER_SKILL_KEYS].sort());
    for (const k of LEITNER_SKILL_KEYS) expect(RULES[k].rule.length).toBeGreaterThan(20);
  });

  it("conditions name only features and word classes that exist", () => {
    const features: readonly string[] = [...VERB_KEYS, ...NOUN_KEYS];
    const paradigms: readonly string[] = [...VERB_PARADIGMS, ...NOUN_PARADIGMS];
    for (const k of LEITNER_SKILL_KEYS) {
      for (const a of [...RULES[k].notes, ...RULES[k].traps]) {
        for (const f of a.requires) expect(features).toContain(f);
        for (const p of a.paradigms) expect(paradigms).toContain(p);
      }
    }
  });
});

describe("rulesFor", () => {
  it("lists title, rule, notes and traps in catalog order; everything in the transition", () => {
    const r = rulesFor(["subst.dekl-a", "subst.nom"], ALL_UNLOCKED);
    expect(r.map((x) => x.key)).toEqual(["subst.nom", "subst.dekl-a"]);
    expect(r[0].title).toBe(SKILL_CATALOG.find((s) => s.key === "subst.nom")!.label);
    expect(r[0].notes).toHaveLength(3);
  });

  it("hides traps that need a locked feature (dative unlocked without nominative)", () => {
    const shown = (u: { features: ReadonlySet<FeatureKey>; paradigms: ReadonlySet<Paradigm> }) => rulesFor(["subst.dat"], u)[0].traps.join(" ");
    expect(shown(lessons(["subst.nom", "subst.dat", "subst.dekl-a"]))).toMatch(/Nom\. Pl\./);
    expect(shown(lessons(["subst.dat", "subst.dekl-a"]))).not.toMatch(/Nom\. Pl\./);
  });

  it("only the a-declension and the nominative: no other case, no other declension", () => {
    const u = lessons(["subst.nom", "subst.dekl-a"]);
    const t = text(rulesFor(["subst.nom", "subst.dekl-a"], u));
    expect(t).not.toMatch(/Akk|Dat|kons|o-Dekl|Neutr|templ/);
    expect(t).toMatch(/-ae/);
  });

  it("dative of the a-declension only: endings and traps of the a-declension only", () => {
    const t = text(rulesFor(["subst.dat"], lessons(["subst.nom", "subst.dat", "subst.dekl-a"])));
    expect(t).toMatch(/amicae, amicis/);
    expect(t).not.toMatch(/-ibus|horto|o-Deklination|kons\./);
  });

  it("verbs: a conjugation without the consonant one does not mention it", () => {
    const t = text(rulesFor(["verb.3p", "verb.konj-e"], lessons(["verb.3p", "verb.konj-e"])));
    expect(t).not.toMatch(/legere|lego|currunt|kons\./);
  });
});
