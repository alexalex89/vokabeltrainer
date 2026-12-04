import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { Home } from "@/components/home/home";
import { DesignProvider } from "@/components/design/design-provider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

const ALL = { languages: ["latein", "englisch", "franzoesisch"] };

const ALL_TOPICS = ["dativ", "esse-posse", "verben", "nom-akk", "gemischt"];

/**
 * /api/me (Fächer, ALE-97), /api/grammar/topics (freigeschaltete Themen, ALE-100) und /api/overview bekommen je eine
 * eigene Antwort; ein Response-Body ist nur einmal lesbar.
 */
function respond(fetchMock: ReturnType<typeof vi.fn>, body: unknown, me: unknown = ALL, topics: string[] = ALL_TOPICS) {
  fetchMock.mockImplementation(async (url: string) => json(url === "/api/me" ? me : url === "/api/grammar/topics" ? { topics } : body));
}

const overview = (streak: { current: number; longest: number; practicedToday: boolean }, total = 0) => ({
  total,
  boxes: [total, 0, 0, 0, 0],
  due: total,
  errors: 0,
  lessons: [],
  streak,
});

describe("Home streak", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the streak with a link to the statistics, even without vocabs in this language", async () => {
    respond(fetchMock, overview({ current: 2, longest: 4, practicedToday: false }));
    render(<Home />);
    const line = await screen.findByTestId("home-streak");
    expect(line).toHaveTextContent("Lernserie: 2 Tage – heute noch üben!");
    expect(screen.getByRole("link", { name: "Statistik" })).toHaveAttribute("href", "/statistik");
  });

  it("invites to start a new streak after a broken one", async () => {
    respond(fetchMock, overview({ current: 0, longest: 4, practicedToday: false }));
    render(<Home />);
    expect(await screen.findByTestId("home-streak")).toHaveTextContent("Heute üben, um eine neue Lernserie zu starten.");
  });

  it("hides the streak line before the first practice", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }, 3));
    render(<Home />);
    await screen.findByText("Karteikasten");
    expect(screen.queryByTestId("home-streak")).not.toBeInTheDocument();
  });

  it("offers to add vocabs only to admins (ALE-90)", async () => {
    fetchMock.mockImplementation(async () => json(overview({ current: 0, longest: 0, practicedToday: false })));
    const { unmount } = render(<Home />);
    expect(await screen.findByText(/Noch keine Vokabeln für Latein/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Jetzt Vokabeln anlegen" })).not.toBeInTheDocument();
    expect(screen.getByText(/Sobald eine Lektion für dich freigeschaltet ist/)).toBeInTheDocument();
    unmount();
    render(<Home canManage />);
    expect(await screen.findByRole("link", { name: "Jetzt Vokabeln anlegen" })).toHaveAttribute("href", "/admin");
  });

  it("offers a new login when the session expired", async () => {
    fetchMock.mockResolvedValue({ type: "opaqueredirect", ok: false, status: 0 });
    render(<Home />);
    expect(await screen.findByText("Deine Anmeldung ist abgelaufen.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Neu anmelden" })).toBeInTheDocument();
  });

  it("explains that learning needs an own account, without a reload button (ALE-91)", async () => {
    const details = "Zum Lernen brauchst du ein eigenes Konto.";
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "Forbidden", details }), { status: 403 }));
    render(<Home />);
    expect(await screen.findByText(details)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Neu anmelden" })).not.toBeInTheDocument();
  });
});

describe("Home: Einprägen and Abfragen (ALE-96)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const withLessons = {
    ...overview({ current: 0, longest: 0, practicedToday: false }, 5),
    lessons: [
      { id: "l0", name: "Lektion 0", textbookName: "Buch A", count: 0, grammar: false }, // leer: nicht zum Einprägen, nicht vorausgewählt
      { id: "l1", name: "Lektion 1", textbookName: "Buch A", count: 3, grammar: false },
      { id: "l2", name: "Lektion 2", textbookName: "Buch A", count: 2, grammar: false },
    ],
  };

  it("offers to study a visible lesson, without changing the progress", async () => {
    respond(fetchMock, withLessons);
    render(<Home />);
    expect(await screen.findByText("Einprägen")).toBeInTheDocument();
    expect(screen.getByText(/Ändert deinen Lernstand nicht/)).toBeInTheDocument();
    const select = screen.getByRole("combobox", { name: "Lektion zum Einprägen" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Buch A – Lektion 1 (3)", "Buch A – Lektion 2 (2)"]);
    expect(screen.getByRole("link", { name: "Lektion ansehen" })).toHaveAttribute("href", "/einpraegen?language=latein&lessonId=l1");
    fireEvent.change(select, { target: { value: "l2" } });
    expect(screen.getByRole("link", { name: "Lektion ansehen" })).toHaveAttribute("href", "/einpraegen?language=latein&lessonId=l2");
  });

  it("ALE-99: offers the Latin form trainer with quick start, only for Latin", async () => {
    respond(fetchMock, withLessons);
    render(<Home />);
    expect(await screen.findByText("Grammatik: Formen üben")).toBeInTheDocument();
    const card = screen.getByTestId("grammar-card");
    expect(within(card).getByRole("link", { name: "Dativ" })).toHaveAttribute("href", "/grammatik?topic=dativ");
    expect(within(card).getByRole("link", { name: "esse/posse" })).toHaveAttribute("href", "/grammatik?topic=esse-posse");
    expect(within(card).getByRole("link", { name: "Alle Themen" })).toHaveAttribute("href", "/grammatik");
    // ALE-101: Wiederholen nach Lernstand pro Fertigkeit
    expect(within(card).getByRole("link", { name: "Fällige Grammatik" })).toHaveAttribute("href", "/grammatik?topic=faellig");
    fireEvent.click(screen.getByRole("tab", { name: "Englisch" }));
    expect(await screen.findByText("Abfragen (Karteikasten)")).toBeInTheDocument();
    expect(screen.queryByTestId("grammar-card")).not.toBeInTheDocument();
  });

  it("ALE-100: the grammar card only offers unlocked topics and is hidden without any", async () => {
    respond(fetchMock, withLessons, ALL, ["nom-akk", "gemischt"]);
    const { unmount } = render(<Home />);
    const card = await screen.findByTestId("grammar-card");
    expect(within(card).getAllByRole("link").map((l) => l.textContent)).toEqual(["Fällige Grammatik", "Alle Themen", "Nachschlagen"]);
    unmount();
    respond(fetchMock, withLessons, ALL, ["dativ", "gemischt"]);
    const second = render(<Home />);
    const card2 = await screen.findByTestId("grammar-card");
    expect(within(card2).getAllByRole("link").map((l) => l.textContent)).toEqual(["Fällige Grammatik", "Dativ", "Alle Themen", "Nachschlagen"]);
    second.unmount();
    respond(fetchMock, withLessons, ALL, []);
    render(<Home />);
    expect(await screen.findByText("Abfragen (Karteikasten)")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain("/api/grammar/topics");
    expect(screen.queryByTestId("grammar-card")).not.toBeInTheDocument();
  });

  it("ALE-102: the grammar card links to Nachschlagen and offers only Latin lessons with grammar", async () => {
    respond(fetchMock, withLessons);
    const { unmount } = render(<Home />);
    const card = await screen.findByTestId("grammar-card");
    expect(within(card).getByRole("link", { name: "Nachschlagen" })).toHaveAttribute("href", "/grammatik/nachschlagen");
    // keine Lektion mit Grammatik: kein Einstieg
    expect(within(card).queryByRole("link", { name: "Grammatik ansehen" })).not.toBeInTheDocument();
    unmount();

    // l0 hat Grammatik, aber keine Vokabeln: der Einstieg steht darum in der Grammatik-Karte, nicht beim Einprägen
    const lessons = withLessons.lessons.map((l) => ({ ...l, grammar: l.id !== "l1" }));
    respond(fetchMock, { ...withLessons, lessons });
    render(<Home />);
    const card2 = await screen.findByTestId("grammar-card");
    const select = within(card2).getByRole("combobox", { name: "Lektion für Grammatik" });
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Buch A – Lektion 0", "Buch A – Lektion 2"]);
    expect(within(card2).getByRole("link", { name: "Grammatik ansehen" })).toHaveAttribute("href", "/grammatik/lektion?lessonId=l0");
    fireEvent.change(select, { target: { value: "l2" } });
    expect(within(card2).getByRole("link", { name: "Grammatik ansehen" })).toHaveAttribute("href", "/grammatik/lektion?lessonId=l2");
  });

  it("ALE-102: lessons with grammar but no practicable topic yet still get the lesson entry, without practice links", async () => {
    respond(fetchMock, { ...withLessons, lessons: withLessons.lessons.map((l) => ({ ...l, grammar: l.id === "l2" })) }, ALL, []);
    render(<Home />);
    const card = await screen.findByTestId("grammar-card");
    expect(within(card).getAllByRole("link").map((l) => l.textContent)).toEqual(["Nachschlagen", "Grammatik ansehen"]);
  });

  it("ALE-104: the Heute card mixes due vocabs with due grammar, only for Latin", async () => {
    respond(fetchMock, withLessons);
    render(<Home />);
    const card = await screen.findByTestId("today-card");
    expect(card).toHaveTextContent("5 fällige Vokabeln und fällige Grammatik in einer Runde.");
    expect(within(card).getByRole("link", { name: "Heute lernen" })).toHaveAttribute("href", "/heute?language=latein");
    fireEvent.click(screen.getByRole("tab", { name: "Englisch" }));
    expect(await screen.findByText("Abfragen (Karteikasten)")).toBeInTheDocument();
    expect(screen.queryByTestId("today-card")).not.toBeInTheDocument();
  });

  it("ALE-104: the Heute card names at most SESSION_LIMIT vocabs", async () => {
    respond(fetchMock, { ...withLessons, due: 35 });
    render(<Home />);
    expect(await screen.findByTestId("today-card")).toHaveTextContent("20 fällige Vokabeln und fällige Grammatik in einer Runde.");
  });

  it("ALE-104: no due vocabs but unlocked grammar: the Heute card offers the due grammar", async () => {
    respond(fetchMock, { ...withLessons, due: 0 });
    render(<Home />);
    expect(await screen.findByTestId("today-card")).toHaveTextContent("Fällige Grammatik in einer Runde.");
  });

  it("ALE-104: without unlocked grammar the Heute card is a pure vocab mix", async () => {
    respond(fetchMock, withLessons, ALL, []);
    render(<Home />);
    const card = await screen.findByTestId("today-card");
    expect(card).toHaveTextContent("5 fällige Vokabeln in einer Runde.");
    expect(card).not.toHaveTextContent("Grammatik");
  });

  it("calls the Leitner card Abfragen (Karteikasten)", async () => {
    respond(fetchMock, withLessons);
    render(<Home />);
    expect(await screen.findByText("Abfragen (Karteikasten)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "5 fällige Vokabeln abfragen" })).toHaveAttribute("href", "/lernen?language=latein&mode=leitner");
  });
});

describe("Home in the designs (ALE-89)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the streak prominently with a flame in Bunt", async () => {
    respond(fetchMock, overview({ current: 5, longest: 5, practicedToday: false }));
    render(
      <DesignProvider initialDesign="bunt" initialSound>
        <Home />
      </DesignProvider>,
    );
    const streak = await screen.findByTestId("home-streak");
    expect(streak).toHaveTextContent("5 Tage Lernserie");
    expect(streak).toHaveTextContent("heute noch üben!");
    expect(streak.querySelector("svg.lucide-flame")).not.toBeNull();
  });

  it("marks the language tabs for their accent colour", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }));
    render(<Home />);
    expect(await screen.findByRole("tab", { name: "Latein" })).toHaveAttribute("data-language", "latein");
    expect(screen.getByRole("tab", { name: "Englisch" })).toHaveAttribute("data-language", "englisch");
  });

  it("offers the design choice even when loading fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<Home />);
    expect(await screen.findByRole("radiogroup", { name: "Design" })).toBeInTheDocument();
  });
});

describe("Home: subjects of the class (ALE-97)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows only the learner's subjects and loads the overview for the first one, once", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }), { languages: ["franzoesisch"] });
    render(<Home />);
    expect(await screen.findByText(/Noch keine Vokabeln für Französisch/)).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Französisch"]);
    expect(screen.getByRole("tab", { name: "Französisch" })).toHaveAttribute("data-language", "franzoesisch");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me", "/api/overview?language=franzoesisch"]);
  });

  it("switches between the learner's subjects", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }), { languages: ["latein", "franzoesisch"] });
    render(<Home />);
    fireEvent.click(await screen.findByRole("tab", { name: "Französisch" }));
    expect(await screen.findByText(/Noch keine Vokabeln für Französisch/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/overview?language=franzoesisch");
  });

  it("explains a class without subjects and loads no overview", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }), { languages: [] });
    render(<Home />);
    expect(await screen.findByText(/noch keine Fächer freigeschaltet/)).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me"]);
  });

  it("falls back to all subjects on an unexpected answer", async () => {
    respond(fetchMock, overview({ current: 0, longest: 0, practicedToday: false }), {});
    render(<Home />);
    expect(await screen.findByRole("tab", { name: "Englisch" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });

  it("shows the error of /api/me", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: "Forbidden", details: "Kein Konto." }), { status: 403 }));
    render(<Home />);
    expect(await screen.findByText("Kein Konto.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me"]);
  });
});
