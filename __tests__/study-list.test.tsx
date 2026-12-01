import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { StudyList } from "@/components/study/study-list";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const base = { stemForms: null, genitive: null, genus: null, irregular: false, simplePast: null, pastParticiple: null, example: null };
const study = {
  lesson: { id: "l1", name: "Lektion 1", textbookName: "Buch A" },
  vocabs: [
    { ...base, id: "a", term: "servus", meanings: ["Sklave", "Diener"], wordType: "noun", genitive: "servī", genus: "m", example: "Servus laborat." },
    { ...base, id: "b", term: "et", meanings: ["und"], wordType: "other" },
    { ...base, id: "c", term: "vocāre", meanings: ["rufen"], wordType: "verb", stemForms: "vocō, vocāvī, vocātum" },
  ],
};

const rows = () => within(screen.getByRole("list", { name: "Vokabeln" })).getAllByRole("listitem");

describe("StudyList (ALE-96)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => json(study));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads the lesson and shows all vocabs like in the book, with forms and example", async () => {
    render(<StudyList language="latein" lessonId="l1" />);
    expect(await screen.findByText("Buch A – Lektion 1")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/study?language=latein&lessonId=l1");
    expect(rows()).toHaveLength(3);
    expect(rows()[0]).toHaveTextContent("servus, servī m.");
    expect(rows()[0]).toHaveTextContent("Sklave, Diener");
    expect(rows()[0]).toHaveTextContent("Servus laborat.");
    expect(rows()[2]).toHaveTextContent("vocāre, vocō, vocāvī, vocātum");
    expect(screen.getByRole("radio", { name: "Alles zeigen" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: "Alle aufdecken" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lektion abfragen" })).toHaveAttribute("href", "/lernen?language=latein&mode=test&lessonId=l1");
  });

  it("covering the foreign side removes term, forms and example from the page; a tap reveals exactly one row and a second tap covers it again", async () => {
    render(<StudyList language="latein" lessonId="l1" />);
    await screen.findByText("Buch A – Lektion 1");
    fireEvent.click(screen.getByRole("radio", { name: "Latein abdecken" }));

    expect(screen.queryByText(/servus/)).not.toBeInTheDocument();
    expect(screen.queryByText("Servus laborat.")).not.toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent("Sklave, Diener");

    const buttons = within(screen.getByRole("list", { name: "Vokabeln" })).getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(buttons[0]);
    expect(rows()[0]).toHaveTextContent("servus, servī m.");
    expect(rows()[0]).toHaveTextContent("Servus laborat.");
    expect(buttons[0]).toHaveAttribute("aria-expanded", "true");
    expect(rows()[1]).not.toHaveTextContent("et");

    fireEvent.click(buttons[0]);
    expect(screen.queryByText(/servus/)).not.toBeInTheDocument();
  });

  it("covering German keeps the foreign side and the example visible", async () => {
    render(<StudyList language="latein" lessonId="l1" />);
    await screen.findByText("Buch A – Lektion 1");
    fireEvent.click(screen.getByRole("radio", { name: "Deutsch abdecken" }));
    expect(screen.queryByText(/Sklave/)).not.toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent("servus, servī m.");
    expect(rows()[0]).toHaveTextContent("Servus laborat.");
  });

  it("reveal all / cover all, and switching the view covers everything again", async () => {
    render(<StudyList language="latein" lessonId="l1" />);
    await screen.findByText("Buch A – Lektion 1");
    fireEvent.click(screen.getByRole("radio", { name: "Latein abdecken" }));
    fireEvent.click(screen.getByRole("button", { name: "Alle aufdecken" }));
    expect(rows()[1]).toHaveTextContent("et");
    expect(rows()[2]).toHaveTextContent("vocāre");
    fireEvent.click(screen.getByRole("button", { name: "Alle abdecken" }));
    expect(screen.queryByText(/vocāre/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Alle aufdecken" }));
    fireEvent.click(screen.getByRole("radio", { name: "Deutsch abdecken" }));
    expect(screen.queryByText(/Sklave/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Latein abdecken" }));
    expect(screen.queryByText(/servus/)).not.toBeInTheDocument();
  });

  it("english: the foreign side is labelled Englisch", async () => {
    fetchMock.mockImplementation(async () =>
      json({ ...study, vocabs: [{ ...base, id: "e", term: "to go", meanings: ["gehen"], wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone" }] }),
    );
    render(<StudyList language="englisch" lessonId="l1" />);
    await screen.findByText("Buch A – Lektion 1");
    expect(rows()[0]).toHaveTextContent("to go – went – gone");
    fireEvent.click(screen.getByRole("radio", { name: "Englisch abdecken" }));
    expect(screen.queryByText(/went/)).not.toBeInTheDocument();
  });

  it("shuffles the order and goes back to the book order", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(<StudyList language="latein" lessonId="l1" />);
    await screen.findByText("Buch A – Lektion 1");
    fireEvent.click(screen.getByRole("button", { name: "Mischen" }));
    expect(rows()[0]).toHaveTextContent("et");
    fireEvent.click(screen.getByRole("button", { name: "Reihenfolge wie im Buch" }));
    expect(rows()[0]).toHaveTextContent("servus");
  });

  it("shows the readable message for a locked lesson", async () => {
    fetchMock.mockImplementation(async () => json({ error: "Not found", details: "Diese Lektion gibt es nicht oder sie ist für dich nicht freigeschaltet." }, 404));
    render(<StudyList language="latein" lessonId="x" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("nicht freigeschaltet");
    expect(screen.queryByRole("list", { name: "Vokabeln" })).not.toBeInTheDocument();
  });

  it("an empty lesson says so", async () => {
    fetchMock.mockImplementation(async () => json({ ...study, vocabs: [] }));
    render(<StudyList language="latein" lessonId="l1" />);
    expect(await screen.findByText("Diese Lektion hat noch keine Vokabeln.")).toBeInTheDocument();
  });
});
