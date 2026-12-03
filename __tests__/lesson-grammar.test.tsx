import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { LessonGrammar, NOTHING_NEW_MESSAGE, NO_SKILLS_MESSAGE } from "@/components/grammar/lesson-grammar";

/** ALE-102: Grammatik einer Lektion – Regeln, Mustertabellen mit „neu“, Beispiele, Jetzt üben; nur fetch ist gemockt. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const row = (key: string, label: string, stem: string, ending: string, isNew = false) => ({ key, label, stem, ending, isNew });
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
      rows: [row("nom.sg", "Nom. Sg.", "amic", "a"), row("dat.sg", "Dat. Sg.", "amic", "ae", true), row("nom.pl", "Nom. Pl.", "amic", "ae"), row("dat.pl", "Dat. Pl.", "amic", "is", true)],
    },
    {
      id: "pattern:victor",
      paradigm: "decl-kons",
      label: "konsonantische Deklination",
      term: "victor",
      meaning: "Sieger",
      irregular: false,
      isNew: true,
      rows: [row("nom.sg", "Nom. Sg.", "victor", "", true), row("dat.sg", "Dat. Sg.", "victor", "i", true)],
    },
  ],
  examples: [{ vocabId: "v1", term: "puella", meanings: ["Mädchen"], paradigm: "a-Deklination", table: [{ key: "dat.sg", label: "Dat. Sg.", form: "puellae" }] }],
  topics: ["dativ"],
};

describe("LessonGrammar", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the new rules, pattern tables with stem-ending and neu markers, examples and practice", async () => {
    fetchMock.mockResolvedValue(json(dative));
    render(<LessonGrammar lessonId="l2" />);
    expect(await screen.findByRole("heading", { name: "Grammatik – Lektion 2" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/lesson?lessonId=l2");
    expect(screen.getByText("Der Dativ ist der Fall des indirekten Objekts.")).toBeInTheDocument();

    const [a, kons] = screen.getAllByTestId("pattern-table");
    // neue Zeilen: Text „neu“, nicht nur Farbe; Tabelle selbst nicht neu
    expect(within(a).getByRole("heading")).toHaveTextContent(/^a-Deklination$/);
    const rows = within(a).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["Nom.amic-aamic-ae", "Dat.neuamic-aeamic-is"]);
    expect(rows.map((r) => r.hasAttribute("data-new"))).toEqual([false, true]);
    // ganze Tabelle neu; victor ohne sichtbare Endung, also ohne Trennstrich
    expect(within(kons).getByRole("heading")).toHaveTextContent("konsonantische Deklinationneu");
    expect(within(kons).getAllByRole("row")[1]).toHaveTextContent(/^Nom\.neuvictor$/);
    // drei Spalten (Bezeichnung, Sg., Pl.)
    expect(within(a).getAllByRole("row").map((r) => r.children.length)).toEqual([3, 3, 3]);

    expect(screen.getByTestId("lesson-example")).toHaveTextContent("puella");
    expect(screen.getByTestId("form-table")).toHaveTextContent("puellae");
    expect(screen.getByRole("link", { name: "Jetzt üben: Dativ" })).toHaveAttribute("href", "/grammatik?topic=dativ");
    expect(screen.getByRole("link", { name: "Nachschlagen" })).toHaveAttribute("href", "/grammatik/nachschlagen");
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toHaveAttribute("href", "/");
    expect(screen.queryByTestId("lesson-grammar-hint")).not.toBeInTheDocument();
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
  });

  it("a hidden lesson shows the error with a way back", async () => {
    fetchMock.mockResolvedValue(json({ error: "Not found", details: "Diese Lektion gibt es nicht oder sie ist für dich nicht freigeschaltet." }, 404));
    render(<LessonGrammar lessonId="lx" />);
    expect(await screen.findByText(/nicht freigeschaltet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toBeInTheDocument();
  });
});
