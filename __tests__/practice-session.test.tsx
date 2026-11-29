import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PracticeSession } from "@/components/practice/practice-session";

const cards = [
  { id: "v1", prompt: "servus", wordType: "noun", lessonName: "L1", fields: ["meaning", "genitive", "genus"] },
  { id: "v2", prompt: "et", wordType: "other", lessonName: "L1", fields: ["meaning"] },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("PracticeSession", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks the required fields, submits once even on double submit, shows feedback and moves on", async () => {
    let resolveAnswer: (r: Response) => void = () => {};
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/api/practice?")) return Promise.resolve(json({ cards }));
      return new Promise<Response>((r) => (resolveAnswer = r));
    });

    render(<PracticeSession language="latein" mode="leitner" />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("servus");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/practice?language=latein&mode=leitner");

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
});
