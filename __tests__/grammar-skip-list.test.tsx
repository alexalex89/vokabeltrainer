import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { GrammarSkipList } from "@/components/admin/grammar-skip-list";

/** ALE-99: Admin-Liste „übersprungene Wörter mit Grund“; ALE-101: unsichere Wörter bestätigen. */
function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("GrammarSkipList", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists skipped words with reason and counts usable and other words", async () => {
    fetchMock.mockResolvedValue(
      json({
        applicable: true,
        usable: 12,
        other: 4,
        skipped: [
          { id: "a", term: "victor", status: "unsure", reason: "Genitiv fehlt", wordType: "noun", genus: "m", genitive: null, stemForms: null },
          { id: "b", term: "aqua frīgida", status: "excluded", reason: "Ausdruck aus mehreren Wörtern", wordType: "noun", genus: "f", genitive: null, stemForms: null },
        ],
      }),
    );
    render(<GrammarSkipList lessonId="l1" version={1} />);
    expect(await screen.findByText("Grammatik: übersprungene Wörter (2)")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/lessons/l1/grammar");
    expect(screen.getByText(/12 Wörter kommen in den Formentrainer, 4 sonstige Wörter/)).toBeInTheDocument();
    expect(screen.getByText("unsicher: Genitiv fehlt")).toBeInTheDocument();
    expect(screen.getByText("ausgeschlossen: Ausdruck aus mehreren Wörtern")).toBeInTheDocument();
    // nur unsichere Wörter lassen sich bestätigen
    expect(screen.getAllByRole("button", { name: "Bestätigen" })).toHaveLength(1);
  });

  it("ALE-101: confirms an unsure noun with paradigm, suggested stem and flags, with a preview, then reloads", async () => {
    const report = (skipped: unknown[]) => json({ applicable: true, usable: 1, other: 0, skipped });
    const thermae = { id: "t", term: "thermae", status: "unsure", reason: "Genitiv fehlt", wordType: "noun", genus: "f", genitive: null, stemForms: null };
    fetchMock.mockResolvedValueOnce(report([thermae])).mockResolvedValueOnce(json({ status: "ok" })).mockResolvedValueOnce(report([]));
    render(<GrammarSkipList lessonId="l1" version={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Bestätigen" }));
    const form = screen.getByTestId("confirm-form");
    expect(within(form).getByRole("button", { name: "Speichern" })).toBeDisabled();
    // Substantiv: nur Deklinationen zur Auswahl
    expect(within(form).getAllByRole("option").map((o) => o.textContent)).toEqual(["Paradigma wählen …", "a-Deklination", "o-Deklination", "konsonantische Deklination"]);
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "decl-a" } });
    fireEvent.click(within(form).getByLabelText("nur Plural"));
    expect(within(form).getByLabelText("Stamm")).toHaveValue("therm");
    expect(within(form).getByTestId("form-table")).toHaveTextContent("thermis");
    expect(within(form).getByTestId("form-table")).not.toHaveTextContent("Sg.");
    fireEvent.click(within(form).getByRole("button", { name: "Speichern" }));
    expect(await screen.findByText("Grammatik: übersprungene Wörter (0)")).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/vocabs/t/lexeme");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({ paradigm: "decl-a", stem: "therm", flags: ["pluralOnly"] });
  });

  it("ALE-101: verbs offer conjugations, an own stem overrides the suggestion until the paradigm changes", async () => {
    const legere = { id: "l", term: "legere", status: "unsure", reason: "Konsonantische Konjugation mit oder ohne i-Erweiterung?", wordType: "verb", genus: null, genitive: null, stemForms: "legit" };
    fetchMock.mockResolvedValueOnce(json({ applicable: true, usable: 0, other: 0, skipped: [legere] }));
    render(<GrammarSkipList lessonId="l1" version={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Bestätigen" }));
    const form = screen.getByTestId("confirm-form");
    expect(within(form).queryByLabelText("Neutrum")).not.toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "conj-kons" } });
    expect(within(form).getByLabelText("Stamm")).toHaveValue("leg");
    fireEvent.change(within(form).getByLabelText("Stamm"), { target: { value: "reg" } });
    expect(within(form).getByTestId("form-table")).toHaveTextContent("regunt");
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "conj-kons-i" } });
    expect(within(form).getByLabelText("Stamm")).toHaveValue("leg");
    fireEvent.click(within(form).getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByTestId("confirm-form")).not.toBeInTheDocument();
  });

  it("ALE-101: a failed save keeps the message and reloads the list (409: the word is no longer unsure)", async () => {
    const legere = { id: "l", term: "legere", status: "unsure", reason: "x", wordType: "verb", genus: null, genitive: null, stemForms: "legit" };
    const report = json({ applicable: true, usable: 0, other: 0, skipped: [legere] });
    fetchMock
      .mockResolvedValueOnce(report)
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Conflict", details: "Das Wort ist nicht (mehr) unsicher." }), { status: 409, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(json({ applicable: true, usable: 0, other: 0, skipped: [legere] }));
    render(<GrammarSkipList lessonId="l1" version={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Bestätigen" }));
    const form = screen.getByTestId("confirm-form");
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "conj-kons" } });
    fireEvent.click(within(form).getByRole("button", { name: "Speichern" }));
    expect(await within(form).findByText(/nicht \(mehr\) unsicher/)).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({ paradigm: "conj-kons", stem: "leg", flags: [] });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][0]).toBe("/api/lessons/l1/grammar");
  });

  it("ALE-101: no Neutrum for the a-declension (a neuter noun's default is not sent)", async () => {
    const mare = { id: "m", term: "mare", status: "unsure", reason: "x", wordType: "noun", genus: "n", genitive: null, stemForms: null };
    fetchMock.mockResolvedValueOnce(json({ applicable: true, usable: 0, other: 0, skipped: [mare] })).mockResolvedValue(json({ applicable: true, usable: 1, other: 0, skipped: [] }));
    render(<GrammarSkipList lessonId="l1" version={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Bestätigen" }));
    const form = screen.getByTestId("confirm-form");
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "decl-kons" } });
    expect(within(form).getByLabelText("Neutrum")).toBeChecked();
    fireEvent.change(within(form).getByLabelText("Paradigma"), { target: { value: "decl-a" } });
    expect(within(form).queryByLabelText("Neutrum")).not.toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Stamm"), { target: { value: "mar" } });
    fireEvent.click(within(form).getByRole("button", { name: "Speichern" }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({ paradigm: "decl-a", stem: "mar", flags: [] });
  });

  it("renders nothing for other languages", async () => {
    fetchMock.mockResolvedValue(json({ applicable: false }));
    const { container } = render(<GrammarSkipList lessonId="l1" version={1} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
