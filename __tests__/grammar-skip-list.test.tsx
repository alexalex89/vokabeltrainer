import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { GrammarSkipList } from "@/components/admin/grammar-skip-list";

/** ALE-99: Admin-Liste „übersprungene Wörter mit Grund“, nur lesend. */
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
          { id: "a", term: "victor", status: "unsure", reason: "Genitiv fehlt" },
          { id: "b", term: "aqua frīgida", status: "excluded", reason: "Ausdruck aus mehreren Wörtern" },
        ],
      }),
    );
    render(<GrammarSkipList lessonId="l1" version={1} />);
    expect(await screen.findByText("Grammatik: übersprungene Wörter (2)")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/lessons/l1/grammar");
    expect(screen.getByText(/12 Wörter kommen in den Formentrainer, 4 sonstige Wörter/)).toBeInTheDocument();
    expect(screen.getByText("unsicher: Genitiv fehlt")).toBeInTheDocument();
    expect(screen.getByText("ausgeschlossen: Ausdruck aus mehreren Wörtern")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders nothing for other languages", async () => {
    fetchMock.mockResolvedValue(json({ applicable: false }));
    const { container } = render(<GrammarSkipList lessonId="l1" version={1} />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
