import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { GrammarLookup } from "@/components/grammar/grammar-lookup";

/** ALE-101: Nachschlagen – Wortliste mit Suche, Formentabelle und Regeln; nur fetch ist gemockt. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const overview = {
  words: [
    { vocabId: "v1", term: "puella", meanings: ["Mädchen"], paradigm: "a-Deklination" },
    { vocabId: "v2", term: "hortus", meanings: ["Garten"], paradigm: "o-Deklination" },
  ],
  rules: [{ key: "subst.nom", title: "Nominativ (Sg. und Pl.)", rule: "Der Nominativ ist der Fall des Subjekts.", notes: ["a-Deklination: Nom. Pl. auf -ae."], traps: ["Eine Falle."] }],
  patterns: [
    {
      id: "pattern:amica",
      paradigm: "decl-a",
      label: "a-Deklination",
      term: "amīca",
      meaning: "Freundin",
      irregular: false,
      isNew: false,
      rows: [
        { key: "nom.sg", stem: "amic", ending: "a", isNew: false },
        { key: "nom.pl", stem: "amic", ending: "ae", isNew: false },
      ],
    },
  ],
};
const detail = {
  word: { vocabId: "v1", term: "puella", meanings: ["Mädchen"], paradigm: "a-Deklination" },
  table: [
    { key: "nom.sg", label: "Nom. Sg.", form: "puella" },
    { key: "nom.pl", label: "Nom. Pl.", form: "puellae" },
  ],
  rules: [{ key: "subst.dekl-a", title: "a-Deklination", rule: "Wörter der a-Deklination enden auf -a.", notes: [], traps: [] }],
};

describe("GrammarLookup", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists words, filters by word or meaning and shows the rules", async () => {
    fetchMock.mockResolvedValue(json(overview));
    render(<GrammarLookup />);
    const list = await screen.findByRole("list", { name: "Wörter" });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/lookup");
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(["puellaa-Deklination", "hortuso-Deklination"]);
    fireEvent.change(screen.getByLabelText("Wort suchen"), { target: { value: "GARTEN" } });
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(["hortuso-Deklination"]);
    fireEvent.change(screen.getByLabelText("Wort suchen"), { target: { value: "puēl" } });
    expect(within(screen.getByRole("list", { name: "Wörter" })).getAllByRole("button")).toHaveLength(1);
    expect(screen.getByTestId("rules")).toHaveTextContent("Nominativ (Sg. und Pl.)");
    expect(screen.getByTestId("rules")).toHaveTextContent("a-Deklination: Nom. Pl. auf -ae.");
    expect(screen.getByTestId("rules")).toHaveTextContent("Achtung: Eine Falle.");
  });

  it("shows the form table and the rules of a word, and goes back", async () => {
    fetchMock.mockImplementation(async (url: string) => json(url.includes("vocabId=") ? detail : overview));
    render(<GrammarLookup />);
    fireEvent.click(await screen.findByRole("button", { name: /puella/ }));
    expect(await screen.findByTestId("lookup-word")).toHaveTextContent("puella");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/grammar/lookup?vocabId=v1");
    expect(screen.getByTestId("form-table")).toHaveTextContent("puellae");
    expect(screen.getByText("Regeln zu diesem Wort")).toBeInTheDocument();
    expect(screen.getByText("Wörter der a-Deklination enden auf -a.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zurück zur Liste" }));
    expect(await screen.findByRole("list", { name: "Wörter" })).toBeInTheDocument();
  });

  it("ALE-102: shows the pattern tables with stem and ending, no neu markers", async () => {
    fetchMock.mockResolvedValue(json(overview));
    render(<GrammarLookup />);
    expect(await screen.findByText("Mustertabellen")).toBeInTheDocument();
    const table = screen.getByTestId("pattern-table");
    expect(table).toHaveTextContent("amīca – Freundin");
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent(/^Nom\.amic-aamic-ae$/);
    expect(within(table).queryByText("neu")).not.toBeInTheDocument();
  });

  it("ALE-103: pattern tables and rules come before the word list", async () => {
    fetchMock.mockResolvedValue(json(overview));
    render(<GrammarLookup />);
    await screen.findByText("Mustertabellen");
    const titles = [...document.querySelectorAll("[data-slot=card-title]")].map((t) => t.textContent);
    expect(titles).toEqual(["Mustertabellen", "Regeln", expect.stringMatching(/^Wörter/)]);
  });

  it("explains when nothing is unlocked; a vanished word shows the error with a way back", async () => {
    fetchMock.mockResolvedValue(json({ words: [], rules: [], patterns: [] }));
    const { unmount } = render(<GrammarLookup />);
    expect(await screen.findByTestId("lookup-empty")).toHaveTextContent("noch keine Grammatik");
    unmount();
    fetchMock.mockImplementation(async (url: string) =>
      url.includes("vocabId=") ? json({ error: "Not found", details: "Dieses Wort gibt es zum Nachschlagen gerade nicht." }, 404) : json(overview),
    );
    render(<GrammarLookup />);
    fireEvent.click(await screen.findByRole("button", { name: /hortus/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zurück zur Liste" })).toBeInTheDocument();
  });
});
