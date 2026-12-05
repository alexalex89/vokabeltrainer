import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { LessonGrammar, NOTHING_NEW_MESSAGE, NO_SKILLS_MESSAGE, NO_TABLES_MESSAGE } from "@/components/grammar/lesson-grammar";

/** ALE-102: Grammatik einer Lektion – Regeln, Mustertabellen mit „neu“, Beispiele, Jetzt üben; nur fetch ist gemockt. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const row = (key: string, stem: string, ending: string, isNew = false) => ({ key, stem, ending, isNew });
const base = { lesson: { id: "l2", name: "Lektion 2", textbookName: "Buch" }, reason: null, skills: [], tables: [], examples: [], topics: [] };
const dative = {
  ...base,
  skills: [{ key: "subst.dat", title: "Dativ (Sg. und Pl.)", rule: "Der Dativ ist der Fall des indirekten Objekts.", notes: [], traps: ["Eine Falle."] }],
  tables: [
    {
      id: "pattern:amica",
      paradigm: "decl-a",
      label: "a-Deklination",
      term: "amīca",
      meaning: "Freundin",
      irregular: false,
      isNew: false,
      rows: [row("nom.sg", "amic", "a"), row("dat.sg", "amic", "ae", true), row("nom.pl", "amic", "ae"), row("dat.pl", "amic", "is", true)],
    },
    {
      id: "pattern:victor",
      paradigm: "decl-kons",
      label: "konsonantische Deklination",
      term: "victor",
      meaning: "Sieger",
      irregular: false,
      isNew: true,
      rows: [row("nom.sg", "victor", "", true), row("dat.sg", "victor", "i", true)],
    },
  ],
  examples: [{ vocabId: "v1", term: "puella", meanings: ["Mädchen"], paradigm: "a-Deklination", kind: "noun", table: [{ key: "dat.sg", label: "Dat. Sg.", form: "puellae" }] }],
  topics: ["dativ"],
};
const vocTable = {
  id: "pattern:vocare",
  paradigm: "conj-a",
  label: "a-Konjugation",
  term: "vocāre",
  meaning: "rufen",
  irregular: false,
  isNew: true,
  rows: [row("1sg", "voc", "o", true), row("2sg", "voc", "as", true)],
};
const ambulare = { vocabId: "v2", term: "ambulāre", meanings: ["spazieren gehen"], paradigm: "a-Konjugation", kind: "verb", table: [{ key: "1sg", label: "1. Pers.", form: "ambulo" }] };
const mixed = { ...dative, tables: [...dative.tables, vocTable], examples: [...dative.examples, ambulare] };
const verbsOnly = { ...dative, tables: [vocTable], examples: [ambulare] };

describe("LessonGrammar", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("overview: links to Deklination (Nomen) and Konjugation (Verben) above the rules, no tables, rules and practice unchanged", async () => {
    fetchMock.mockResolvedValue(json(mixed));
    render(<LessonGrammar lessonId="l 2" />);
    expect(await screen.findByRole("heading", { name: "Grammatik – Lektion 2" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/lesson?lessonId=l%202");

    const decl = screen.getByRole("link", { name: "Deklination (Nomen)" });
    const conj = screen.getByRole("link", { name: "Konjugation (Verben)" });
    expect(decl).toHaveAttribute("href", "/grammatik/lektion?lessonId=l%202&tabellen=deklination");
    expect(conj).toHaveAttribute("href", "/grammatik/lektion?lessonId=l%202&tabellen=konjugation");
    expect(decl).toHaveClass("h-11");
    // ganz oben: vor der Karte „Regeln“
    const rules = screen.getByText("Regeln");
    expect(decl.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(conj.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.queryByTestId("pattern-table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("form-table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-example")).not.toBeInTheDocument();
    expect(screen.queryByText("Mustertabellen")).not.toBeInTheDocument();

    expect(screen.getByText("Der Dativ ist der Fall des indirekten Objekts.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jetzt üben: Dativ" })).toHaveAttribute("href", "/grammatik?topic=dativ");
    expect(screen.getByRole("link", { name: "Nachschlagen" })).toHaveAttribute("href", "/grammatik/nachschlagen");
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toHaveAttribute("href", "/");
    expect(screen.queryByTestId("lesson-grammar-hint")).not.toBeInTheDocument();
  });

  it.each([
    ["only nouns", dative, "Deklination (Nomen)", "Konjugation (Verben)"],
    ["only verbs", verbsOnly, "Konjugation (Verben)", "Deklination (Nomen)"],
  ])("overview with %s: the link of the other kind is missing", async (_name, body, present, missing) => {
    fetchMock.mockResolvedValue(json(body));
    render(<LessonGrammar lessonId="l2" />);
    expect(await screen.findByRole("link", { name: present })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: missing })).not.toBeInTheDocument();
  });

  it("Deklination: only noun pattern tables and noun examples, with stem-ending and neu markers, a way back", async () => {
    fetchMock.mockResolvedValue(json(mixed));
    render(<LessonGrammar lessonId="l2" tables="deklination" />);
    expect(await screen.findByRole("heading", { name: "Deklination (Nomen) – Lektion 2" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/lesson?lessonId=l2");

    const tables = screen.getAllByTestId("pattern-table");
    expect(tables.map((t) => t.getAttribute("data-paradigm"))).toEqual(["decl-a", "decl-kons"]);
    const [a, kons] = tables;
    // neue Zeilen: Text „neu“, nicht nur Farbe; Tabelle selbst nicht neu
    expect(within(a).getByRole("heading")).toHaveTextContent(/^a-Deklination$/);
    const rows = within(a).getAllByRole("row").slice(1);
    // ALE-106: Gen. als leerer Platzhalter zwischen Nom. und Dat.
    expect(rows.map((r) => r.textContent)).toEqual(["Nom.amic-aamic-ae", "Gen.kommt später", "Dat.neuamic-aeamic-is"]);
    expect(rows.map((r) => r.hasAttribute("data-new"))).toEqual([false, false, true]);
    // ganze Tabelle neu; victor ohne sichtbare Endung, also ohne Trennstrich
    expect(within(kons).getByRole("heading")).toHaveTextContent("konsonantische Deklinationneu");
    expect(within(kons).getAllByRole("row")[1]).toHaveTextContent(/^Nom\.neuvictor$/);
    // drei Spalten (Bezeichnung, Sg., Pl.)
    expect(within(a).getAllByRole("row").map((r) => r.children.length)).toEqual([3, 3, 3, 3]);

    expect(screen.getAllByTestId("lesson-example").map((e) => within(e).getByRole("heading").textContent)).toEqual(["puella"]);
    expect(screen.getByTestId("form-table")).toHaveTextContent("puellae");

    expect(screen.getByRole("link", { name: "Zurück zur Grammatik" })).toHaveAttribute("href", "/grammatik/lektion?lessonId=l2");
    expect(screen.queryByTestId("rules")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Jetzt üben/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Deklination (Nomen)" })).not.toBeInTheDocument();
  });

  it("Konjugation: only verb pattern tables and verb examples", async () => {
    fetchMock.mockResolvedValue(json(mixed));
    render(<LessonGrammar lessonId="l2" tables="konjugation" />);
    expect(await screen.findByRole("heading", { name: "Konjugation (Verben) – Lektion 2" })).toBeInTheDocument();
    const [voc] = screen.getAllByTestId("pattern-table");
    expect(screen.getAllByTestId("pattern-table")).toHaveLength(1);
    expect(voc).toHaveAttribute("data-paradigm", "conj-a");
    expect(within(voc).getByRole("heading")).toHaveTextContent("a-Konjugationneu");
    expect(screen.getAllByTestId("lesson-example").map((e) => within(e).getByRole("heading").textContent)).toEqual(["ambulāre"]);
    expect(screen.getByRole("link", { name: "Zurück zur Grammatik" })).toHaveAttribute("href", "/grammatik/lektion?lessonId=l2");
  });

  it("a kind without tables: a hint and the way back", async () => {
    fetchMock.mockResolvedValue(json(dative));
    render(<LessonGrammar lessonId="l2" tables="konjugation" />);
    expect(await screen.findByTestId("lesson-grammar-hint")).toHaveTextContent(NO_TABLES_MESSAGE);
    expect(screen.queryByTestId("pattern-table")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zurück zur Grammatik" })).toHaveAttribute("href", "/grammatik/lektion?lessonId=l2");
  });

  it.each([
    ["no-skills", NO_SKILLS_MESSAGE],
    ["nothing-new", NOTHING_NEW_MESSAGE],
  ])("%s: a hint, a link to Nachschlagen, no tables and no practice", async (reason, message) => {
    fetchMock.mockResolvedValue(json({ ...base, reason }));
    render(<LessonGrammar lessonId="l2" />);
    expect(await screen.findByTestId("lesson-grammar-hint")).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: "Nachschlagen" })).toHaveAttribute("href", "/grammatik/nachschlagen");
    expect(screen.queryByTestId("pattern-table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Jetzt üben/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Deklination|Konjugation/ })).not.toBeInTheDocument();
  });

  it("a hidden lesson shows the error with a way back", async () => {
    fetchMock.mockResolvedValue(json({ error: "Not found", details: "Diese Lektion gibt es nicht oder sie ist für dich nicht freigeschaltet." }, 404));
    render(<LessonGrammar lessonId="lx" />);
    expect(await screen.findByText(/nicht freigeschaltet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toBeInTheDocument();
  });
});
