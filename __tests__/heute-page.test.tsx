import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const search = vi.hoisted(() => ({ current: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.current) }));

import HeutePage from "@/app/heute/page";

/** ALE-104: /heute mischt nur bei Latein Grammatik dazu. */
describe("/heute", () => {
  const fetchMock = vi.fn();
  const card = { id: "v1", prompt: "et", wordType: "other", lessonName: "L1", fields: ["meaning"] };
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => new Response(JSON.stringify(url === "/api/grammar/due" ? { tasks: [] } : { cards: [card] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("invalid language: message, no request", () => {
    search.current = "language=klingonisch";
    render(<HeutePage />);
    expect(screen.getByText("Ungültiger Link.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Latin: due vocabs and due grammar", async () => {
    search.current = "language=latein";
    render(<HeutePage />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual(["/api/grammar/due", "/api/practice?language=latein&mode=leitner"]);
  });

  it("another subject: pure vocab mix, never Latin grammar", async () => {
    search.current = "language=englisch";
    render(<HeutePage />);
    expect(await screen.findByTestId("prompt")).toHaveTextContent("et");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/practice?language=englisch&mode=leitner"]);
  });
});
