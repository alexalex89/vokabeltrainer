import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const search = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.current) }));

import LektionGrammatikPage from "@/app/grammatik/lektion/page";

/** ALE-106: Übersicht oder Tabellenansicht (Deklination/Konjugation) aus dem Link. */
describe("/grammatik/lektion", () => {
  const fetchMock = vi.fn();
  const body = { lesson: { id: "l2", name: "Lektion 2", textbookName: "Buch" }, reason: null, skills: [], tables: [], examples: [], topics: [] };
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["", "tabellen=deklination", "lessonId=l2&tabellen=foo", "lessonId=l2&tabellen="])("invalid link %j: message and way back, no request", (qs) => {
    search.current = qs;
    render(<LektionGrammatikPage />);
    expect(screen.getByText("Ungültiger Link.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toHaveAttribute("href", "/");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["lessonId=l2", "Grammatik – Lektion 2"],
    ["lessonId=l2&tabellen=deklination", "Deklination (Nomen) – Lektion 2"],
    ["lessonId=l2&tabellen=konjugation", "Konjugation (Verben) – Lektion 2"],
  ])("%s shows %s", async (qs, heading) => {
    search.current = qs;
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
    render(<LektionGrammatikPage />);
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/grammar/lesson?lessonId=l2");
  });
});
