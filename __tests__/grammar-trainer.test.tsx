import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DUE, GrammarTopics, GrammarTrainer, FormTable } from "@/components/grammar/grammar-trainer";
import { ALL_FEATURES, generate, formTable, type FeatureKey, type Lexeme } from "@/lib/latin/forms";
import { gradeBuild, gradeIdentify, gradeLemma, gradeSort, type Task } from "@/lib/latin/tasks";
import { gradeSentence, parseSentence, type SentenceTask } from "@/lib/latin/sentences";
import { ALL_UNLOCKED } from "@/lib/latin/skills";

/** ALE-99: Formentrainer-Oberfläche; die Bewertung kommt aus der echten Logik, nur fetch ist gemockt. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const puella: Lexeme = { vocabId: "v1", paradigm: "decl-a", stem: "puell", lemma: "puella", flags: [] };
const word = { vocabId: "v1", term: "puella", meanings: ["Mädchen"] };
const identify: Task = { id: "1", type: "identify", vocabId: "v1", skillKey: "subst.dat", word, form: "puellae", key: "dat.sg", chips: ["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"] };
const build: Task = { id: "2", type: "build", vocabId: "v1", skillKey: "subst.dat", word, key: "dat.pl", label: "Dat. Pl." };
const chain: Task = {
  id: "3",
  type: "chain",
  vocabId: "v1",
  skillKey: "subst.dat",
  word,
  start: "puella",
  startKey: "nom.sg",
  steps: [
    { key: "nom.pl", change: "Pl." },
    { key: "dat.pl", change: "Dat." },
  ],
};

describe("GrammarTrainer", () => {
  const fetchMock = vi.fn();
  const posted: Record<string, unknown>[] = [];
  function serve(tasks: Task[]) {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/grammar/tasks")) return json({ tasks });
      const body = JSON.parse(String(init?.body));
      posted.push(body);
      return json(Array.isArray(body.answer) ? gradeIdentify(puella, body.key, body.answer, ALL_FEATURES) : gradeBuild(puella, body.key, body.answer, ALL_FEATURES));
    });
  }
  beforeEach(() => {
    fetchMock.mockReset();
    posted.length = 0;
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("identify: all readings must be tapped; a partial answer shows the solution and the table", async () => {
    serve([identify, identify]);
    render(<GrammarTrainer topic="dativ" />);
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puellae");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/tasks?topic=dativ");

    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Tippe mindestens eine Bestimmung an.")).toBeInTheDocument();
    expect(posted).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Dat. Sg." }));
    expect(screen.getByRole("button", { name: "Dat. Sg." })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Leider falsch.")).toBeInTheDocument();
    expect(screen.getByText("„puellae“ ist Dat. Sg. oder Nom. Pl.")).toBeInTheDocument();
    expect(screen.getByTestId("form-table")).toHaveTextContent("puellis");
    // Auflösung an den Chips: beide richtigen markiert, nach dem Prüfen nicht mehr umschaltbar
    expect(screen.getByRole("button", { name: "Nom. Pl." })).toHaveTextContent("✓ Nom. Pl.");
    fireEvent.click(screen.getByRole("button", { name: "Nom. Pl." }));
    expect(screen.getByRole("button", { name: "Nom. Pl." })).toHaveAttribute("aria-pressed", "false");
    expect(posted[0]).toEqual({ vocabId: "v1", taskType: "identify", skillKey: "subst.dat", key: "dat.sg", answer: ["dat.sg"] });

    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    fireEvent.click(await screen.findByRole("button", { name: "Dat. Sg." }));
    fireEvent.click(screen.getByRole("button", { name: "Nom. Pl." }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("1 von 2 Antworten richtig");
    // Nochmal lädt eine neue Runde
    fireEvent.click(screen.getByRole("button", { name: /Nochmal/ }));
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puellae");
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).startsWith("/api/grammar/tasks"))).toHaveLength(2);
  });

  it("sends a double submit only once", async () => {
    serve([build]);
    render(<GrammarTrainer topic="dativ" />);
    const input = await screen.findByPlaceholderText("ohne Längenzeichen");
    fireEvent.change(input, { target: { value: "puellis" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted).toHaveLength(1);
  });

  it("build: input without macrons, Enter submits and continues", async () => {
    serve([build]);
    render(<GrammarTrainer topic="dativ" />);
    const input = await screen.findByPlaceholderText("ohne Längenzeichen");
    expect(screen.getByTestId("grammar-prompt")).toHaveTextContent("Bilde Dat. Pl.");
    fireEvent.change(input, { target: { value: "puellis" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted[0]).toMatchObject({ taskType: "build", key: "dat.pl", answer: "puellis" });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("1 von 1 Antworten richtig");
  });

  it("chain: each step is graded on its own and continues from the correct form after a mistake", async () => {
    serve([chain]);
    render(<GrammarTrainer topic="dativ" />);
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puella → Pl.");
    const input = screen.getByPlaceholderText("ohne Längenzeichen");
    fireEvent.change(input, { target: { value: "puellas" } });
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Leider falsch.")).toBeInTheDocument();
    expect(screen.getByText("Richtig: puellae")).toBeInTheDocument();
    expect(screen.getByText(/„puellas“ ist Akk\. Pl\. – gefragt war Nom\. Pl\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("Schritt 2 von 2");
    expect(screen.getByTestId("grammar-prompt")).toHaveTextContent("puellae → Dat.");
    fireEvent.change(screen.getByPlaceholderText("ohne Längenzeichen"), { target: { value: "puellīs" } });
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted.map((p) => [p.taskType, p.key])).toEqual([
      ["chain", "nom.pl"],
      ["chain", "dat.pl"],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("1 von 2 Antworten richtig");
  });

  it("ALE-101: the due round loads from /api/grammar/due and answers like a topic round", async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/grammar/due") return json({ tasks: [build] });
      const body = JSON.parse(String(init?.body));
      posted.push(body);
      return json(gradeBuild(puella, body.key, body.answer, ALL_FEATURES));
    });
    render(<GrammarTrainer topic={DUE} />);
    const input = await screen.findByLabelText(/Bilde/);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/due");
    expect(screen.getByText("Fällige Grammatik")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "puellis" } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted[0]).toEqual({ vocabId: "v1", taskType: "build", skillKey: "subst.dat", key: "dat.pl", answer: "puellis" });
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByRole("button", { name: "Nochmal Fällige Grammatik" })).toBeInTheDocument();
  });

  it("ALE-101: explains an empty due round (nothing due / no words)", async () => {
    fetchMock.mockImplementation(async () => json({ tasks: [], reason: "nothing-due" }));
    const { unmount } = render(<GrammarTrainer topic={DUE} />);
    expect(await screen.findByTestId("grammar-empty")).toHaveTextContent("Gerade ist keine Grammatik fällig");
    expect(screen.getByRole("link", { name: "Anderes Thema" })).toHaveAttribute("href", "/grammatik");
    unmount();
    fetchMock.mockImplementation(async () => json({ tasks: [], reason: "no-words" }));
    render(<GrammarTrainer topic={DUE} />);
    expect(await screen.findByTestId("grammar-empty")).toHaveTextContent("noch keine Grammatik zum Wiederholen");
  });

  it("explains when there are no words for the topic", async () => {
    serve([]);
    render(<GrammarTrainer topic="esse-posse" />);
    expect(await screen.findByText(/noch keine Wörter zum Üben/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anderes Thema" })).toHaveAttribute("href", "/grammatik");
  });

  it("offers to skip a task the server no longer accepts", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith("/api/grammar/tasks") ? json({ tasks: [build] }) : json({ error: "Conflict", details: "Dieses Wort wird gerade nicht geübt." }, 409),
    );
    render(<GrammarTrainer topic="dativ" />);
    fireEvent.change(await screen.findByPlaceholderText("ohne Längenzeichen"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Dieses Wort wird gerade nicht geübt.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aufgabe überspringen" }));
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("0 von 0 Antworten richtig");
  });

  it("ALE-100: shows only the chips of the task (unlocked features)", async () => {
    serve([{ ...identify, skillKey: "subst.nom-akk", key: "nom.pl", chips: ["nom.sg", "akk.sg", "nom.pl", "akk.pl"] }]);
    render(<GrammarTrainer topic="nom-akk" />);
    const group = await screen.findByRole("group", { name: "Bestimmungen" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Nom. Sg.", "Nom. Pl.", "Akk. Sg.", "Akk. Pl."]);
  });

  it("ALE-106: chips follow Nom., Dat., Akk. (no genitive chip)", async () => {
    serve([{ ...identify, key: "dat.sg", chips: ["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"] }]);
    render(<GrammarTrainer topic="dativ" />);
    const group = await screen.findByRole("group", { name: "Bestimmungen" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Nom. Sg.", "Nom. Pl.", "Dat. Sg.", "Dat. Pl.", "Akk. Sg.", "Akk. Pl."]);
  });

  it("ALE-100: explains a locked topic", async () => {
    fetchMock.mockImplementation(async () => json({ tasks: [], locked: true }));
    render(<GrammarTrainer topic="dativ" />);
    expect(await screen.findByText("„Dativ“ ist für dich noch nicht freigeschaltet. Es kommt mit einer späteren Lektion.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anderes Thema" })).toHaveAttribute("href", "/grammatik");
  });
});

describe("GrammarTopics", () => {
  const fetchMock = vi.fn();
  const topics = (list: string[]) => fetchMock.mockImplementation(async () => json({ topics: list }));
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the quick start first and all topics", async () => {
    topics(["dativ", "esse-posse", "verben", "nom-akk", "gemischt"]);
    render(<GrammarTopics />);
    const quick = (await screen.findByText("Schnellstart")).closest("[data-slot=card]") as HTMLElement;
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/topics");
    expect(within(quick).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/grammatik?topic=dativ", "/grammatik?topic=esse-posse"]);
    expect(screen.getByRole("link", { name: "Alles gemischt" })).toHaveAttribute("href", "/grammatik?topic=gemischt");
    expect(screen.getByRole("link", { name: "Nominativ/Akkusativ" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Verbformen" })).toBeInTheDocument();
    // ALE-101: Wiederholen nach Lernstand und Nachschlagen
    expect(screen.getByRole("link", { name: "Fällige Grammatik" })).toHaveAttribute("href", "/grammatik?topic=faellig");
    expect(screen.getByRole("link", { name: "Nachschlagen: Formen und Regeln" })).toHaveAttribute("href", "/grammatik/nachschlagen");
  });

  it("ALE-100: only unlocked topics; quick start only if one of its topics is unlocked", async () => {
    topics(["nom-akk", "gemischt"]);
    const { unmount } = render(<GrammarTopics />);
    expect(await screen.findByRole("link", { name: "Nominativ/Akkusativ" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Fällige Grammatik", "Nachschlagen: Formen und Regeln", "Nominativ/Akkusativ", "Alles gemischt"]);
    expect(screen.queryByText("Schnellstart")).not.toBeInTheDocument();
    unmount();
    topics([]);
    render(<GrammarTopics />);
    expect(await screen.findByTestId("no-grammar")).toHaveTextContent("noch keine Grammatik freigeschaltet");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

describe("FormTable", () => {
  it("shows Sg./Pl. columns, Pluralwörter only Pl.", () => {
    const { unmount } = render(<FormTable rows={formTable(puella)} />);
    expect(screen.getByRole("columnheader", { name: "Sg." })).toBeInTheDocument();
    unmount();
    const plural: Lexeme = { vocabId: "v2", paradigm: "decl-a", stem: "diviti", lemma: "divitiae", flags: ["pluralOnly"] };
    render(<FormTable rows={formTable(plural)} />);
    expect(screen.queryByRole("columnheader", { name: "Sg." })).not.toBeInTheDocument();
    expect(screen.getByTestId("form-table")).toHaveTextContent("divitiis");
    expect(generate(plural)).toHaveLength(3);
  });

  it("ALE-100: only unlocked rows (no dative row before the dative)", () => {
    render(<FormTable rows={formTable(puella, new Set(["nom.sg", "nom.pl", "akk.sg", "akk.pl"] as const))} />);
    const table = screen.getByTestId("form-table");
    // Kopf + Nom. + Gen. (Platzhalter, ALE-106) + Akk.
    expect(within(table).getAllByRole("row").map((r) => r.querySelector("th")?.firstChild?.textContent)).toEqual([undefined, "Nom.", "Gen.", "Akk."]);
    expect(table).not.toHaveTextContent("Dat.");
    expect(table).not.toHaveTextContent("puellis");
  });

  it("ALE-106: noun order Nom., Gen. (empty placeholder), Dat., Akk.; verbs without placeholder", () => {
    render(<FormTable rows={formTable(puella)} />);
    const table = screen.getByTestId("form-table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("th")?.firstChild?.textContent)).toEqual(["Nom.", "Gen.", "Dat.", "Akk."]);
    const gen = rows[1];
    expect(gen).toHaveAttribute("data-placeholder");
    expect([...gen.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["", ""]);
    expect(rows[2]).toHaveTextContent(/^Dat\.puellaepuellis$/);
    expect(rows[3]).toHaveTextContent(/^Akk\.puellampuellas$/);
  });

  it("ALE-106: without a nominative row the genitive placeholder still comes first", () => {
    render(<FormTable rows={formTable(puella, new Set(["dat.sg", "dat.pl", "akk.sg", "akk.pl"] as const))} />);
    const rows = within(screen.getByTestId("form-table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("th")?.firstChild?.textContent)).toEqual(["Gen.", "Dat.", "Akk."]);
  });

  it("ALE-106: verb tables have no genitive placeholder", () => {
    const voc: Lexeme = { vocabId: "v3", paradigm: "conj-a", stem: "voc", lemma: "vocare", flags: [] };
    render(<FormTable rows={formTable(voc)} />);
    const table = screen.getByTestId("form-table");
    expect(table).not.toHaveTextContent("Gen.");
    expect(table.querySelector("[data-placeholder]")).toBeNull();
  });
});

describe("ALE-103: Satzaufgaben", () => {
  const fetchMock = vi.fn();
  const posted: Record<string, unknown>[] = [];
  const hortus: Lexeme = { vocabId: "v5", paradigm: "decl-o", stem: "hort", lemma: "hortus", flags: [] };
  const ambulare: Lexeme = { vocabId: "v2", paradigm: "conj-a", stem: "ambul", lemma: "ambulare", flags: [] };
  const lexemes = new Map([puella, hortus, ambulare].map((l) => [l.vocabId, l]));
  const words = [
    { vocabId: "v1", term: "puella", meanings: ["Mädchen"], form: "puellae" },
    { vocabId: "v5", term: "hortus", meanings: ["Garten"], form: "hortum" },
    { vocabId: "v2", term: "ambulare", meanings: ["spazieren gehen"], form: "ambulant" },
  ];
  const task = (exercise: SentenceTask["exercise"], over: Partial<SentenceTask> = {}): SentenceTask => ({
    id: "1",
    type: "sentence",
    exercise,
    skillKey: exercise === "akkusativ" ? "satz.akk-objekt" : exercise === "dativ" ? "satz.dat-objekt" : "satz.subjekt-praedikat",
    words,
    roles: ["subjekt", "praedikat", "akk-objekt", "dat-objekt"],
    ...over,
  });
  function serve(url: string, tasks: SentenceTask[]) {
    fetchMock.mockImplementation(async (u: string, init?: RequestInit) => {
      if (u === url) return json({ tasks });
      const body = JSON.parse(String(init?.body));
      posted.push(body);
      const tokens = body.words.map((w: { vocabId: string; form: string }) => ({ lex: lexemes.get(w.vocabId)!, form: w.form }));
      return json(gradeSentence({ exercise: body.exercise, ...body.answer }, tokens, parseSentence(tokens, ALL_UNLOCKED)[0]));
    });
  }
  beforeEach(() => {
    fetchMock.mockReset();
    posted.length = 0;
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("akkusativ: tap words, the server grades, the analysis of each word is shown", async () => {
    serve("/api/grammar/sentences?exercise=akkusativ", [task("akkusativ")]);
    render(<GrammarTrainer topic="satz:akkusativ" />);
    expect(await screen.findByTestId("sentence-prompt")).toHaveTextContent("Tippe alle Akkusative an.");
    expect(screen.getByTestId("sentence-prompt")).toHaveTextContent("In diesen Übungssätzen steht das Subjekt immer da.");
    const sentence = screen.getByTestId("sentence");
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Tippe mindestens ein Wort an.")).toBeInTheDocument();
    fireEvent.click(within(sentence).getByRole("button", { name: "hortum" }));
    expect(within(sentence).getByRole("button", { name: "hortum" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted).toEqual([{ exercise: "akkusativ", words: words.map(({ vocabId, form }) => ({ vocabId, form })), answer: { exercise: "akkusativ", indices: [1] } }]);
    expect(screen.getByTestId("sentence-analysis")).toHaveTextContent("puellae: Subjekt (Nom. Pl.)");
    expect(screen.getByText("1 / 1 · ✓ 1 · ✗ 0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("1 von 1");
  });

  it("praedikat: one word and the number; a wrong number is wrong", async () => {
    serve("/api/grammar/sentences?exercise=praedikat", [task("praedikat")]);
    render(<GrammarTrainer topic="satz:praedikat" />);
    const sentence = await screen.findByTestId("sentence");
    fireEvent.click(within(sentence).getByRole("button", { name: "puellae" }));
    fireEvent.click(within(sentence).getByRole("button", { name: "ambulant" }));
    expect(within(sentence).getByRole("button", { name: "puellae" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Wähle Singular oder Plural.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Singular" }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Leider falsch.")).toBeInTheDocument();
    expect(screen.getByTestId("sentence-feedback")).toHaveTextContent("Prädikat: „ambulant“ (Plural) – wie das Subjekt „puellae“ (Nom. Pl.).");
  });

  it("satzglieder: a role per word, short chip labels with full accessible names, all tap targets h-11", async () => {
    serve("/api/grammar/sentences?exercise=satzglieder", [task("satzglieder", { roles: ["subjekt", "praedikat", "akk-objekt"] })]);
    render(<GrammarTrainer topic="satz:satzglieder" />);
    await screen.findByTestId("sentence");
    // ohne das aufklappbare Glossar (details hat die Rolle group)
    const groups = screen.getAllByRole("group").filter((g) => g.hasAttribute("aria-labelledby"));
    expect(groups).toHaveLength(3);
    expect(within(groups[0]).getAllByRole("button").map((b) => b.textContent)).toEqual(["Subjekt", "Prädikat", "Akk.-Obj."]);
    expect(within(groups[0]).getByRole("button", { name: "Akkusativ-Objekt" })).toHaveClass("h-11");
    fireEvent.click(within(groups[0]).getByRole("button", { name: "Subjekt" }));
    fireEvent.click(within(groups[1]).getByRole("button", { name: "Akkusativ-Objekt" }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Ordne jedem Wort ein Satzglied zu.")).toBeInTheDocument();
    fireEvent.click(within(groups[2]).getByRole("button", { name: "Prädikat" }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(posted[0].answer).toEqual({ exercise: "satzglieder", roles: ["subjekt", "akk-objekt", "praedikat"] });
  });

  it("the due round mixes form and sentence tasks", async () => {
    serve("/api/grammar/due", [task("dativ", { id: "1" }), task("akkusativ", { id: "2" })]);
    render(<GrammarTrainer topic={DUE} />);
    expect(await screen.findByTestId("sentence-prompt")).toHaveTextContent("Tippe alle Dative an.");
    expect(screen.getByText("Fällige Grammatik")).toBeInTheDocument();
  });

  it("explains a locked or empty sentence exercise", async () => {
    fetchMock.mockImplementation(async () => json({ tasks: [], locked: true }));
    const { unmount } = render(<GrammarTrainer topic="satz:dativ" />);
    expect(await screen.findByTestId("grammar-empty")).toHaveTextContent("„Dative markieren“ ist für dich noch nicht freigeschaltet");
    unmount();
    fetchMock.mockImplementation(async () => json({ tasks: [] }));
    render(<GrammarTrainer topic="satz:dativ" />);
    expect(await screen.findByTestId("grammar-empty")).toHaveTextContent("noch keine Sätze bilden");
  });

  it("topic selection: a card with the unlocked sentence exercises", async () => {
    fetchMock.mockImplementation(async () => json({ topics: ["nom-akk", "gemischt"], sentences: ["praedikat", "satzglieder"] }));
    render(<GrammarTopics />);
    const card = await screen.findByTestId("sentence-exercises");
    expect(within(card).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Prädikat und Numerus", "/grammatik?satz=praedikat"],
      ["Satzglieder zuordnen", "/grammatik?satz=satzglieder"],
    ]);
  });
});

describe("ALE-104: Einordnen und Form → Lernform", () => {
  const fetchMock = vi.fn();
  const posted: { url: string; body: Record<string, unknown> }[] = [];
  const amare: Lexeme = { vocabId: "w1", paradigm: "conj-a", stem: "am", lemma: "amare", flags: [] };
  const lexOf: Record<string, Lexeme> = { w1: amare, v1: puella };
  const sort: Task = {
    id: "1",
    type: "sort",
    skillKey: "verb.praesens",
    cells: ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"],
    items: [
      { vocabId: "w1", form: "amat" },
      { vocabId: "t1", form: "saepe" },
      { vocabId: "w1", form: "amant" },
      { vocabId: "t2", form: "nunc" },
    ],
  };
  const long = "lieben, gern haben, sehr mögen und noch viel mehr Bedeutungen";
  const lemma: Task = {
    id: "2",
    type: "lemma",
    skillKey: "subst.nom-akk",
    form: "puellam",
    lemmas: [
      { vocabId: "w1", text: "amare, amo" },
      { vocabId: "v1", text: "puella, -ae f" },
    ],
    meanings: [
      { vocabId: "v1", text: "Mädchen" },
      { vocabId: "w1", text: long },
    ],
  };
  function serve(tasks: Task[]) {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/grammar/tasks")) return json({ tasks });
      const body = JSON.parse(String(init?.body));
      posted.push({ url, body });
      if (url === "/api/grammar/sort/answer") {
        const items = body.items as { vocabId: string; form: string; cell: FeatureKey | null }[];
        return json(gradeSort(items.map((i) => ({ vocabId: i.vocabId, lex: lexOf[i.vocabId] ?? null, form: i.form, cell: i.cell, known: ALL_FEATURES }))));
      }
      const cands = (body.candidates as string[]).map((id) => ({ lex: lexOf[id], term: id, meanings: ["x"], known: ALL_FEATURES }));
      return json(gradeLemma(body.form, cands, body.lemma, body.meaning));
    });
  }
  beforeEach(() => {
    fetchMock.mockReset();
    posted.length = 0;
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const tile = (name: string) => within(screen.getByRole("group", { name: "Wörter" })).getByRole("button", { name });
  const place = (key: string) => document.querySelector(`[data-place="${key}"]`) as HTMLElement;

  it("sort: several words per field and in „keine Form“, a placed word can be taken back, all must be placed", async () => {
    serve([sort]);
    render(<GrammarTrainer topic="verben" />);
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("Ordne die Wörter ein.");
    expect(screen.queryByTestId("grammar-word")).not.toBeInTheDocument();

    fireEvent.click(tile("amat"));
    fireEvent.click(place("3sg"));
    fireEvent.click(tile("amant"));
    fireEvent.click(place("3sg")); // falsch, gleich wieder aufheben
    expect(place("3sg")).toHaveTextContent("amatamant");
    fireEvent.click(place("3sg")); // nichts ausgewählt: letztes Wort aufheben
    expect(place("3sg")).toHaveTextContent("amat");
    expect(tile("amant")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(place("3pl"));
    fireEvent.click(tile("saepe"));
    fireEvent.click(place("none"));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Ordne zuerst alle Wörter ein.")).toBeInTheDocument();
    expect(posted).toHaveLength(0);
    fireEvent.click(tile("nunc"));
    fireEvent.click(place("none"));
    expect(place("none")).toHaveTextContent("saepenunc");

    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByTestId("grammar-feedback")).toHaveTextContent("Richtig!");
    expect(posted[0]).toEqual({
      url: "/api/grammar/sort/answer",
      body: {
        skillKey: "verb.praesens",
        items: [
          { vocabId: "w1", form: "amat", cell: "3sg" },
          { vocabId: "t1", form: "saepe", cell: null },
          { vocabId: "w1", form: "amant", cell: "3pl" },
          { vocabId: "t2", form: "nunc", cell: null },
        ],
      },
    });
    expect(screen.getByTestId("grammar-feedback")).toHaveTextContent("saepe: keine Form");
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(await screen.findByTestId("grammar-score")).toHaveTextContent("1 von 1");
  });

  it("ALE-106: the sort grid lists nouns as Nom., Dat., Akk. (no genitive field)", async () => {
    serve([{ ...sort, skillKey: "subst.dat", cells: ["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"], items: [{ vocabId: "v1", form: "puellae" }] }]);
    render(<GrammarTrainer topic="dativ" />);
    const grid = await screen.findByTestId("sort-grid");
    const labels = [...grid.children].filter((c) => c.classList.contains("contents")).map((r) => r.firstElementChild?.textContent);
    expect(labels).toEqual(["Nom.", "Dat.", "Akk."]);
  });

  it("sort: a wrong placement is shown with the right fields", async () => {
    serve([sort]);
    render(<GrammarTrainer topic="verben" />);
    await screen.findByTestId("grammar-prompt");
    for (const [name, key] of [["amat", "1sg"], ["saepe", "2sg"], ["amant", "3pl"], ["nunc", "none"]]) {
      fireEvent.click(tile(name));
      fireEvent.click(place(key));
    }
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    const fb = await screen.findByTestId("grammar-feedback");
    expect(fb).toHaveTextContent("Leider falsch.");
    expect(fb).toHaveTextContent("✗ amat: 3. Pers. Sg.");
    expect(fb).toHaveTextContent("✗ saepe: keine Form");
  });

  it("lemma: choose lemma and meaning per chips; long meanings wrap inside the chip", async () => {
    serve([lemma]);
    render(<GrammarTrainer topic="nom-akk" />);
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puellam");
    const longChip = screen.getByRole("radio", { name: long });
    expect(longChip.className).toContain("whitespace-normal");
    expect(longChip.className).toContain("min-h-11");
    expect(longChip.className).not.toContain("whitespace-nowrap");

    fireEvent.click(screen.getByRole("radio", { name: "puella, -ae f" }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByText("Wähle eine Lernform und eine Bedeutung.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Mädchen" }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByTestId("grammar-feedback")).toHaveTextContent("Richtig!");
    expect(posted[0]).toEqual({ url: "/api/grammar/lemma/answer", body: { skillKey: "subst.nom-akk", form: "puellam", candidates: ["w1", "v1"], lemma: "v1", meaning: "v1" } });
    expect(screen.getByTestId("form-table")).toBeInTheDocument();
  });

  it("identify (ALE-104): the diagnosis explains a wrong tapped reading", async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/grammar/tasks")) return json({ tasks: [{ ...identify, form: "puellas", key: "akk.pl" }] });
      const body = JSON.parse(String(init?.body));
      return json(gradeIdentify(puella, body.key, body.answer, ALL_FEATURES));
    });
    render(<GrammarTrainer topic="dativ" />);
    await screen.findByTestId("grammar-prompt");
    fireEvent.click(screen.getByRole("button", { name: "Akk. Sg." }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByTestId("grammar-feedback")).toHaveTextContent("„puellam“ ist Akk. Sg. – gefragt war Akk. Pl. (puellas).");
  });
});
