import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { StatsView } from "@/components/stats/stats-view";
import { LANGUAGES } from "@/lib/types";

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

const lessons = [
  { id: "l1", name: "Lektion 1", textbookName: "Buch", count: 2, boxes: [1, 1, 0, 0, 0], attempts: 4, correct: 3 },
  { id: "l2", name: "Lektion 2", textbookName: "Buch", count: 1, boxes: [1, 0, 0, 0, 0], attempts: 0, correct: 0 },
];

function stats(over: Record<string, unknown> = {}) {
  return {
    streak: { current: 3, longest: 5, practicedToday: false },
    totals: { attempts: 4, correct: 3 },
    recent: { attempts: 0, correct: 0 },
    days: [
      { day: "2026-11-28", attempts: 0, correct: 0, vocabs: 0, boxes: [3, 0, 0, 0, 0] },
      { day: "2026-11-29", attempts: 4, correct: 3, vocabs: 2, boxes: [1, 1, 1, 0, 0] },
    ],
    lessons,
    ...over,
  };
}

describe("StatsView", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(json(stats())));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("ALE-104: lists the skills per mode with box, right/wrong and due date, as a list (no table)", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        json(
          stats({
            skills: [
              { skillKey: "subst.dat", label: "Dativ (Sg. und Pl.)", mode: "erkennen", box: 3, correct: 5, wrong: 1, due: false, dueDay: "2026-12-01" },
              { skillKey: "subst.dat", label: "Dativ (Sg. und Pl.)", mode: "bilden", box: 1, correct: 0, wrong: 2, due: true, dueDay: "2026-11-29" },
            ],
          }),
        ),
      ),
    );
    render(<StatsView />);
    const list = await screen.findByTestId("skill-list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByTestId("skill-subst.dat-erkennen")).toHaveTextContent("Erkennen · Fach 3 · 5 richtig / 1 falsch · fällig ab 01.12.");
    expect(screen.getByTestId("skill-subst.dat-bilden")).toHaveTextContent("Bilden · Fach 1 · 0 richtig / 2 falsch · fällig");
    expect(list.closest("table")).toBeNull();
  });

  it("ALE-104: no skill card without skill progress", async () => {
    render(<StatsView />);
    expect(await screen.findByTestId("streak-current")).toBeInTheDocument();
    expect(screen.queryByText("Grammatik: Fertigkeiten")).not.toBeInTheDocument();
  });

  it("shows streak, accuracy (dash without answers), day labels and the lesson table", async () => {
    render(<StatsView />);
    expect(await screen.findByTestId("streak-current")).toHaveTextContent("3 Tage");
    // ALE-97: erst die Fächer, dann die Statistik des ersten Fachs
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me", "/api/stats?language=latein&days=30"]);
    expect(screen.getByText(/Längste Serie: 5 Tage/)).toBeInTheDocument();
    expect(screen.getByText(/Heute noch nicht geübt/)).toBeInTheDocument();

    expect(screen.getByTestId("accuracy-total")).toHaveTextContent("75 %");
    expect(screen.getByTestId("accuracy-recent")).toHaveTextContent("–");

    // Label ohne Date-Parsing: bleibt unter TZ=America/New_York der 29.11.
    expect(screen.getAllByText("29.11.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("28.11.").length).toBeGreaterThan(0);

    const boxRows = within(screen.getByTestId("box-table")).getAllByRole("row");
    expect(boxRows[2]).toHaveTextContent("29.11.111");

    const rows = within(screen.getByTestId("lesson-table")).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Lektion 1");
    expect(rows[1]).toHaveTextContent("75 %");
    expect(rows[2]).toHaveTextContent("–");
  });

  it("lets the user switch directly from one lesson to another and change the range", async () => {
    render(<StatsView />);
    await screen.findByTestId("streak-current");

    fireEvent.change(screen.getByLabelText("Lektion"), { target: { value: "l1" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=latein&days=30&lessonId=l1"));
    await waitFor(() => expect(screen.getByLabelText("Lektion")).toHaveValue("l1"));

    fireEvent.change(screen.getByLabelText("Lektion"), { target: { value: "l2" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=latein&days=30&lessonId=l2"));

    fireEvent.change(screen.getByLabelText("Zeitraum"), { target: { value: "90" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=latein&days=90&lessonId=l2"));
  });

  it("dims the previous numbers while a new filter is loading", async () => {
    render(<StatsView />);
    await screen.findByTestId("streak-current");
    let resolve: (r: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((r) => (resolve = r)));
    fireEvent.change(screen.getByLabelText("Lektion"), { target: { value: "l1" } });
    expect(screen.getByTestId("stats-body")).toHaveAttribute("aria-busy", "true");

    resolve(json(stats()));
    await waitFor(() => expect(screen.getByTestId("stats-body")).toHaveAttribute("aria-busy", "false"));
  });

  it("drops stale numbers on error and offers to reset the lesson filter", async () => {
    render(<StatsView />);
    await screen.findByTestId("streak-current");
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ error: "Not found" }), { status: 404 })));
    fireEvent.change(screen.getByLabelText("Lektion"), { target: { value: "l1" } });

    expect(await screen.findByText("Not found")).toBeInTheDocument();
    expect(screen.queryByTestId("streak-current")).not.toBeInTheDocument();

    fetchMock.mockImplementation(() => Promise.resolve(json(stats())));
    fireEvent.click(screen.getByText("Alle Lektionen anzeigen"));
    expect(await screen.findByTestId("streak-current")).toBeInTheDocument();
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=latein&days=30");
  });

  it("resets the lesson filter when switching the language", async () => {
    render(<StatsView />);
    await screen.findByTestId("streak-current");
    fireEvent.change(screen.getByLabelText("Lektion"), { target: { value: "l1" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain("lessonId=l1"));

    fireEvent.click(screen.getByRole("tab", { name: "Englisch" }));
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=englisch&days=30"));
  });

  it("keeps the bars readable on a phone when showing 90 days", async () => {
    const days = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ day: `2026-09-${String((i % 28) + 1).padStart(2, "0")}`, attempts: 1, correct: 1, vocabs: 1, boxes: [1, 0, 0, 0, 0] }));
    fetchMock.mockImplementation((url: string) => Promise.resolve(json(stats({ days: days(url.includes("days=90") ? 90 : 30) }))));
    render(<StatsView />);
    const chart = await screen.findByRole("img", { name: /Geübte Vokabeln pro Tag/ });
    expect(chart).toHaveClass("gap-0.5");
    fireEvent.change(screen.getByLabelText("Zeitraum"), { target: { value: "90" } });
    await waitFor(() => expect(screen.getByRole("img", { name: /Geübte Vokabeln pro Tag/ }).children).toHaveLength(90));
    expect(screen.getByRole("img", { name: /Geübte Vokabeln pro Tag/ })).toHaveClass("gap-px");
    expect(screen.getByRole("img", { name: /Verteilung der Vokabeln/ })).toHaveClass("gap-px");
  });

  it("offers a new login next to the lesson reset when the session expired", async () => {
    fetchMock.mockResolvedValue({ type: "opaqueredirect", ok: false, status: 0 });
    render(<StatsView />);
    expect(await screen.findByText("Deine Anmeldung ist abgelaufen.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Neu anmelden" })).toBeInTheDocument();
  });

  it("loads from another endpoint for the admin view of a user (ALE-91)", async () => {
    render(<StatsView endpoint="/api/users/u1/stats" languages={LANGUAGES} />);
    await waitFor(() => expect(fetchMock.mock.calls[0][0]).toBe("/api/users/u1/stats?language=latein&days=30"));
    // feste Fächer: kein /api/me, alle drei Tabs
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("/api/me");
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });

  it("shows only the learner's subjects (ALE-97)", async () => {
    fetchMock.mockImplementation((url: string) => Promise.resolve(json(url === "/api/me" ? { languages: ["englisch"] } : stats())));
    render(<StatsView />);
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/stats?language=englisch&days=30"));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Englisch"]);
  });
});
