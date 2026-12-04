import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, createEvent } from "@testing-library/react";
import { PracticeSession } from "@/components/practice/practice-session";

const cards = [
  { id: "v1", prompt: "servus", wordType: "noun", lessonName: "L1", fields: ["meaning", "genitive", "genus"] },
  { id: "v2", prompt: "et", wordType: "other", lessonName: "L1", fields: ["meaning"] },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

const servusResult = {
  correct: false,
  box: 1,
  fields: [
    { name: "meaning", correct: true, typo: false, expected: "Sklave", given: "Sklave" },
    { name: "genitive", correct: true, typo: false, expected: "servī", given: "servi" },
    { name: "genus", correct: false, typo: false, expected: "m", given: "f" },
  ],
  solution: { example: null },
};
const etResult = { correct: true, box: 2, fields: [{ name: "meaning", correct: true, typo: false, expected: "und", given: "und" }], solution: { example: null } };

/** Enter auf der Bildschirmtastatur: keydown, ohne Formular-Submit verhindert der Browser nichts → requestSubmit */
function pressEnter(el: HTMLElement) {
  const ev = createEvent.keyDown(el, { key: "Enter" });
  fireEvent(el, ev);
  if (!ev.defaultPrevented) (el as HTMLInputElement).form?.requestSubmit();
}

function mouseDownPrevented(el: HTMLElement) {
  const ev = createEvent.mouseDown(el);
  fireEvent(el, ev);
  return ev.defaultPrevented;
}

describe("PracticeSession", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("French (ALE-97): the typed field is labelled French and the genus offers only m and f", async () => {
    const card = { id: "f1", prompt: "die Schule", wordType: "noun", lessonName: "Unité 1", fields: ["term", "genus"] };
    fetchMock.mockImplementation(() => Promise.resolve(json({ cards: [card] })));
    render(<PracticeSession language="franzoesisch" mode="leitner" />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("die Schule");
    expect(screen.getByLabelText("Französisch")).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["m", "f"]);
  });

  it("asks the required fields, submits once even on double submit, shows feedback and moves on", async () => {
    let resolveAnswer: (r: Response) => void = () => {};
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/api/practice?")) return Promise.resolve(json({ cards }));
      return new Promise<Response>((r) => (resolveAnswer = r));
    });

    render(<PracticeSession language="latein" mode="leitner" />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("servus");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/practice?language=latein&mode=leitner");
    expect(screen.getByText("Abfragen (Karteikasten)")).toBeInTheDocument(); // ALE-96: eindeutig vom Einprägen getrennt

    fireEvent.change(screen.getByLabelText("Bedeutung (Deutsch)"), { target: { value: "Sklave" } });
    fireEvent.change(screen.getByLabelText("Genitiv"), { target: { value: "servi" } });
    fireEvent.click(screen.getByRole("radio", { name: "m" }));

    const check = screen.getByText("Prüfen");
    fireEvent.click(check);
    fireEvent.click(check);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      vocabId: "v1",
      mode: "leitner",
      answers: { meaning: "Sklave", genitive: "servi", genus: "m" },
    });

    resolveAnswer(
      json({
        correct: true,
        box: 2,
        fields: [
          { name: "meaning", correct: true, typo: false, expected: "Sklave", given: "Sklave" },
          { name: "genitive", correct: true, typo: false, expected: "servī", given: "servi" },
          { name: "genus", correct: true, typo: false, expected: "m", given: "m" },
        ],
        solution: { example: "Servus laborat." },
      }),
    );
    expect(await screen.findByText("Richtig!")).toBeInTheDocument();
    expect(screen.getByText("→ Fach 2")).toBeInTheDocument();
    expect(screen.getByText("Servus laborat.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText("Weiter"));
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(screen.getByLabelText("Bedeutung (Deutsch)")).toHaveValue("");
  });

  it("shows the correct spelling for an accepted typo", async () => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith("/api/practice?")
          ? json({ cards: [cards[1]] })
          : json({ correct: true, box: 2, fields: [{ name: "meaning", correct: true, typo: true, expected: "preisen", given: "preisne" }], solution: { example: null } }),
      ),
    );
    render(<PracticeSession language="latein" mode="test" lessonId="l1" />);
    await screen.findByTestId("prompt");
    fireEvent.change(screen.getByLabelText("Bedeutung (Deutsch)"), { target: { value: "preisne" } });
    fireEvent.click(screen.getByText("Prüfen"));
    expect(await screen.findByText("Fast richtig – richtig geschrieben: preisen")).toBeInTheDocument();
    expect(screen.queryByText(/→ Fach/)).not.toBeInTheDocument();
  });

  it("shows a message when nothing is due", async () => {
    fetchMock.mockResolvedValue(json({ cards: [] }));
    render(<PracticeSession language="englisch" mode="leitner" />);
    expect(await screen.findByText(/nichts fällig/)).toBeInTheDocument();
  });

  describe("on a phone keyboard", () => {
    function mockAnswers(...results: unknown[]) {
      const queue = [...results];
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(url.startsWith("/api/practice?") ? json({ cards }) : json(queue.shift())),
      );
    }

    it("moves through the text fields with Enter and asks for the genus before checking", async () => {
      mockAnswers(servusResult);
      render(<PracticeSession language="latein" mode="leitner" />);
      await screen.findByTestId("prompt");
      const meaning = screen.getByLabelText("Bedeutung (Deutsch)");
      const genitive = screen.getByLabelText("Genitiv");
      // Fokus setzt ein passiver Effekt nach dem Render
      await waitFor(() => expect(meaning).toHaveFocus());
      expect(meaning).toHaveAttribute("enterkeyhint", "next");

      fireEvent.change(meaning, { target: { value: "Sklave" } });
      pressEnter(meaning);
      expect(genitive).toHaveFocus();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      fireEvent.change(genitive, { target: { value: "servi" } });
      // "go" auch ohne Genus: die Taste muss ein Enter schicken, damit der Hinweis erscheint
      expect(genitive).toHaveAttribute("enterkeyhint", "go");
      pressEnter(genitive);
      expect(await screen.findByText("Bitte Genus wählen")).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(genitive).toHaveFocus();

      // auch der Prüfen-Knopf schickt ohne Genus nicht ab
      fireEvent.click(screen.getByText("Prüfen"));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Bitte Genus wählen")).toBeInTheDocument();

      const genusF = screen.getByRole("radio", { name: "f" });
      expect(mouseDownPrevented(genusF)).toBe(true);
      fireEvent.click(genusF);
      expect(screen.queryByText("Bitte Genus wählen")).not.toBeInTheDocument();
      expect(genitive).toHaveAttribute("enterkeyhint", "go");
      pressEnter(genitive);
      expect(await screen.findByText("Leider falsch.")).toBeInTheDocument();
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).answers).toEqual({ meaning: "Sklave", genitive: "servi", genus: "f" });
    });

    it("keeps the focus (and the keyboard) in the field after checking and goes on with Enter", async () => {
      mockAnswers(servusResult, etResult);
      render(<PracticeSession language="latein" mode="leitner" />);
      await screen.findByTestId("prompt");
      const meaning = screen.getByLabelText("Bedeutung (Deutsch)");
      const genitive = screen.getByLabelText("Genitiv");
      fireEvent.change(meaning, { target: { value: "Sklave" } });
      fireEvent.change(genitive, { target: { value: "servi" } });
      fireEvent.click(screen.getByRole("radio", { name: "f" }));
      genitive.focus();
      pressEnter(genitive);
      await screen.findByText("Leider falsch.");

      expect(genitive).toHaveFocus();
      expect(screen.getByText("Weiter")).not.toHaveFocus();
      expect(genitive).toHaveAttribute("enterkeyhint", "go");
      expect(meaning).toHaveAttribute("enterkeyhint", "go");
      expect(genitive).toHaveAttribute("aria-readonly", "true");
      expect(genitive).not.toHaveAttribute("readonly");
      fireEvent.change(genitive, { target: { value: "anders" } });
      expect(genitive).toHaveValue("servi");

      pressEnter(genitive);
      expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
      const next = screen.getByLabelText("Bedeutung (Deutsch)");
      await waitFor(() => expect(next).toHaveFocus());
      expect(next).toHaveValue("");
      expect(next).toHaveAttribute("enterkeyhint", "go");
    });

    it("focuses Weiter after checking when the focus was not in a field, so Enter still goes on", async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(url.startsWith("/api/practice?") ? json({ cards: [cards[1]] }) : json(etResult)),
      );
      render(<PracticeSession language="latein" mode="test" lessonId="l1" />);
      await screen.findByTestId("prompt");
      (document.activeElement as HTMLElement).blur();
      fireEvent.click(screen.getByText("Prüfen"));
      const weiter = await screen.findByText("Weiter");
      await waitFor(() => expect(weiter).toHaveFocus());
    });

    it("does not take the focus away from the field when tapping Prüfen or Weiter", async () => {
      fetchMock.mockImplementation((url: string) =>
        Promise.resolve(url.startsWith("/api/practice?") ? json({ cards: [cards[1]] }) : json(etResult)),
      );
      render(<PracticeSession language="latein" mode="test" lessonId="l1" />);
      await screen.findByTestId("prompt");
      const check = screen.getByText("Prüfen");
      expect(mouseDownPrevented(check)).toBe(true);
      fireEvent.click(check);
      const next = await screen.findByText("Weiter");
      expect(mouseDownPrevented(next)).toBe(true);
    });

    it("keeps the card and the answers when checking fails, and lets the user try again", async () => {
      let fail = true;
      fetchMock.mockImplementation((url: string) => {
        if (url.startsWith("/api/practice?")) return Promise.resolve(json({ cards: [cards[1]] }));
        if (fail) return Promise.reject(new TypeError("Failed to fetch"));
        return Promise.resolve(json(etResult));
      });
      render(<PracticeSession language="latein" mode="test" lessonId="l1" />);
      await screen.findByTestId("prompt");
      const meaning = screen.getByLabelText("Bedeutung (Deutsch)");
      fireEvent.change(meaning, { target: { value: "und" } });
      fireEvent.click(screen.getByText("Prüfen"));
      expect(await screen.findByText(/Keine Verbindung zum Server/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Erneut laden" })).toBeInTheDocument();
      expect(screen.getByTestId("prompt")).toHaveTextContent("et");
      expect(meaning).toHaveValue("und");

      // der Knopf lädt nur neu und schickt die Antwort nicht noch einmal (unsichtbar) ab
      const reload = vi.fn();
      vi.stubGlobal("location", { ...window.location, reload });
      fireEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
      expect(reload).toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(2);

      fail = false;
      fireEvent.click(screen.getByText("Prüfen"));
      expect(await screen.findByText("Richtig!")).toBeInTheDocument();
      expect(screen.queryByText(/Keine Verbindung zum Server/)).not.toBeInTheDocument();
    });

    describe("with the keyboard covering the lower part of the screen (iOS)", () => {
      class FakeViewport extends EventTarget {
        height = 400;
        offsetTop = 0;
      }
      let vv: FakeViewport;
      let scrollBy: ReturnType<typeof vi.spyOn>;
      beforeEach(() => {
        vv = new FakeViewport();
        Object.defineProperty(window, "visualViewport", { configurable: true, value: vv });
        scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 500, bottom: 560, height: 60 } as DOMRect);
      });
      afterEach(() => {
        Reflect.deleteProperty(window, "visualViewport");
        vi.restoreAllMocks();
      });

      it("scrolls the result and Weiter above the keyboard after checking, keeps the focus, and reserves room below", async () => {
        fetchMock.mockImplementation((url: string) =>
          Promise.resolve(url.startsWith("/api/practice?") ? json({ cards: [cards[1]] }) : json(etResult)),
        );
        render(<PracticeSession language="latein" mode="test" lessonId="l1" />);
        await screen.findByTestId("prompt");
        const meaning = screen.getByLabelText("Bedeutung (Deutsch)");
        meaning.focus();
        fireEvent.change(meaning, { target: { value: "und" } });
        pressEnter(meaning);
        await screen.findByText("Richtig!");

        expect(meaning).toHaveFocus();
        expect(scrollBy).toHaveBeenCalledWith({ top: 560 + 12 - 400 });
        expect(screen.getByTestId("keyboard-spacer")).toHaveStyle({ height: `${window.innerHeight - 400}px` });

        // Tastatur wächst kurz danach (z. B. Vorschlagsleiste) → erneut aufdecken
        scrollBy.mockClear();
        vv.height = 350;
        vv.dispatchEvent(new Event("resize"));
        expect(scrollBy).toHaveBeenCalledWith({ top: 560 + 12 - 350 });

        // Tastatur geht zu, während das Ergebnis steht → Abstandhalter schrumpft mit, kein Scrollen
        scrollBy.mockClear();
        vv.height = window.innerHeight;
        vv.dispatchEvent(new Event("resize"));
        expect(screen.getByTestId("keyboard-spacer")).toHaveStyle({ height: "0px" });
        expect(scrollBy).not.toHaveBeenCalled();

        pressEnter(meaning);
        expect(await screen.findByText("Fertig! 1 von 1 richtig.")).toBeInTheDocument();
        expect(screen.queryByTestId("keyboard-spacer")).not.toBeInTheDocument();
        scrollBy.mockClear();
        vv.height = 300;
        vv.dispatchEvent(new Event("resize"));
        expect(scrollBy).not.toHaveBeenCalled();
      });
    });

    it("offers a new login when the session expired while loading", async () => {
      fetchMock.mockResolvedValue({ type: "opaqueredirect", ok: false, status: 0 });
      render(<PracticeSession language="latein" mode="leitner" />);
      expect(await screen.findByText("Deine Anmeldung ist abgelaufen.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Neu anmelden" })).toBeInTheDocument();
    });
  });
});

describe("PracticeSession: Heute-Mix (ALE-104)", () => {
  const fetchMock = vi.fn();
  const word = { vocabId: "g1", term: "puella", meanings: ["Mädchen"] };
  const identify = { id: "1", type: "identify", vocabId: "g1", skillKey: "subst.nom-akk", word, form: "puellam", key: "akk.sg", chips: ["nom.sg", "akk.sg"] };
  const grammarResult = { correct: true, expected: ["akk.sg"], solution: "„puellam“ ist Akk. Sg.", diagnosis: null, table: [] };
  function serve(vocab: unknown[], grammar: unknown[] | "error") {
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/api/practice?")) return Promise.resolve(json({ cards: vocab }));
      if (url === "/api/grammar/due") return Promise.resolve(grammar === "error" ? new Response("{}", { status: 500 }) : json({ tasks: grammar }));
      if (url === "/api/grammar/answer") return Promise.resolve(json(grammarResult));
      return Promise.resolve(json(etResult));
    });
  }
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("mixes the due grammar between the due cards and counts every answer", async () => {
    serve([cards[1], { ...cards[1], id: "v3" }], [identify]);
    render(<PracticeSession language="latein" mode="leitner" today />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(screen.getByText("Heute")).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 3/)).toBeInTheDocument();
    expect(new Set(fetchMock.mock.calls.map((c) => c[0]))).toEqual(new Set(["/api/grammar/due", "/api/practice?language=latein&mode=leitner"]));

    fireEvent.change(screen.getByLabelText("Bedeutung (Deutsch)"), { target: { value: "und" } });
    fireEvent.click(screen.getByText("Prüfen"));
    fireEvent.click(await screen.findByText("Weiter"));

    // Grammatik mitten in der Runde
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puellam");
    fireEvent.click(screen.getByRole("button", { name: "Akk. Sg." }));
    fireEvent.click(screen.getByRole("button", { name: "Prüfen" }));
    expect(await screen.findByTestId("grammar-feedback")).toHaveTextContent("Richtig!");
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === "/api/grammar/answer")![1].body);
    expect(body).toEqual({ vocabId: "g1", taskType: "identify", skillKey: "subst.nom-akk", key: "akk.sg", answer: ["akk.sg"] });
    fireEvent.click(screen.getByRole("button", { name: "Weiter" }));

    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    fireEvent.change(screen.getByLabelText("Bedeutung (Deutsch)"), { target: { value: "und" } });
    fireEvent.click(screen.getByText("Prüfen"));
    fireEvent.click(await screen.findByText("Weiter"));
    expect(await screen.findByText("Fertig! 3 von 3 richtig.")).toBeInTheDocument();
  });

  it("a grammar task can come first; without due cards the round is only grammar", async () => {
    serve([], [identify]);
    render(<PracticeSession language="latein" mode="leitner" today />);
    expect(await screen.findByTestId("grammar-prompt")).toHaveTextContent("puellam");
  });

  it("without unlocked or due grammar it is a pure vocab mix", async () => {
    serve([cards[1]], []);
    render(<PracticeSession language="latein" mode="leitner" today />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(screen.getByText(/1 \/ 1/)).toBeInTheDocument();
    expect(screen.queryByTestId("grammar-load-failed")).not.toBeInTheDocument();
  });

  it("a failing grammar request does not block the vocabs", async () => {
    serve([cards[1]], "error");
    render(<PracticeSession language="latein" mode="leitner" today />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(screen.getByTestId("grammar-load-failed")).toBeInTheDocument();
  });

  it("Heute in another subject: title Heute, no grammar", async () => {
    serve([cards[1]], [identify]);
    render(<PracticeSession language="englisch" mode="leitner" today />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(screen.getByText("Heute")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("/api/grammar/due");
  });

  it("outside the Heute-Mix no grammar is loaded", async () => {
    serve([cards[1]], [identify]);
    render(<PracticeSession language="latein" mode="leitner" />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("/api/grammar/due");
  });
});
