import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const search = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.current) }));

import EinpraegenPage from "@/app/einpraegen/page";

describe("/einpraegen (ALE-96)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["", "language=french&lessonId=l1", "language=latein"])("invalid link %j: message and way back, no request", (qs) => {
    search.current = qs;
    render(<EinpraegenPage />);
    expect(screen.getByText("Ungültiger Link.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zur Startseite" })).toHaveAttribute("href", "/");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads the lesson from the link", async () => {
    search.current = "language=englisch&lessonId=l9";
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ lesson: { id: "l9", name: "Unit 1", textbookName: "Buch B" }, vocabs: [] }), { status: 200 }));
    render(<EinpraegenPage />);
    expect(await screen.findByText("Buch B – Unit 1")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/study?language=englisch&lessonId=l9");
  });
});
