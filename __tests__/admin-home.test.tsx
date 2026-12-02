import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { AdminHome } from "@/components/admin/admin-home";

const textbooks = [
  {
    id: "t1",
    name: "Latein",
    language: "latein",
    layoutHint: "",
    lessons: [
      { id: "l1", name: "Wortschatz 1", _count: { vocabs: 3 } },
      { id: "l2", name: "Wortschatz 2", _count: { vocabs: 2 } },
    ],
  },
  { id: "t2", name: "Englisch", language: "englisch", layoutHint: "", lessons: [{ id: "e1", name: "Unit 1", _count: { vocabs: 1 } }] },
  { id: "t3", name: "Leer", language: "englisch", layoutHint: "", lessons: [] },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function exportHref() {
  return screen.queryByRole("link", { name: "CSV exportieren" })?.getAttribute("href") ?? null;
}

describe("AdminHome bulk CSV export (ALE-88)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(json(textbooks)));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("disables the export without a selection", async () => {
    render(<AdminHome />);
    await screen.findByLabelText("Wortschatz 1 markieren");
    expect(screen.getByText("0 markiert")).toBeInTheDocument();
    expect(exportHref()).toBeNull();
    expect(screen.getByRole("button", { name: "CSV exportieren" })).toBeDisabled();
  });

  it("exports lessons selected across books and lets them be unselected again", async () => {
    render(<AdminHome />);
    fireEvent.click(await screen.findByLabelText("Wortschatz 2 markieren"));
    fireEvent.click(screen.getByLabelText("Unit 1 markieren"));
    expect(screen.getByText("2 markiert")).toBeInTheDocument();
    expect(exportHref()).toBe("/api/export/csv?lesson=l2&lesson=e1");

    fireEvent.click(screen.getByLabelText("Wortschatz 2 markieren"));
    expect(exportHref()).toBe("/api/export/csv?lesson=e1");
    fireEvent.click(screen.getByLabelText("Unit 1 markieren"));
    expect(exportHref()).toBeNull();
  });

  it("selects and unselects all lessons of one book, and offers this only for books with lessons", async () => {
    render(<AdminHome />);
    await screen.findByLabelText("Wortschatz 1 markieren");
    const latein = screen.getByLabelText("Wortschatz 1 markieren").closest("[data-slot='card']") as HTMLElement;
    fireEvent.click(within(latein).getByRole("button", { name: "Alle markieren" }));
    expect(screen.getByLabelText("Wortschatz 1 markieren")).toBeChecked();
    expect(screen.getByLabelText("Wortschatz 2 markieren")).toBeChecked();
    expect(screen.getByLabelText("Unit 1 markieren")).not.toBeChecked();
    expect(exportHref()).toBe("/api/export/csv?lesson=l1&lesson=l2");

    fireEvent.click(within(latein).getByRole("button", { name: "Keine markieren" }));
    expect(exportHref()).toBeNull();

    // nur Latein und Englisch haben Lektionen, das leere Buch bekommt keinen Knopf
    expect(screen.getAllByRole("button", { name: "Alle markieren" })).toHaveLength(2);
  });

  it("drops selected lessons that no longer exist after reloading", async () => {
    render(<AdminHome />);
    fireEvent.click(await screen.findByLabelText("Wortschatz 2 markieren"));
    fireEvent.click(screen.getByLabelText("Unit 1 markieren"));

    // Lektion löschen → Liste wird neu geladen, Wortschatz 2 ist weg
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : json([{ ...textbooks[0], lessons: [textbooks[0].lessons[0]] }, textbooks[1], textbooks[2]]),
      ),
    );
    const row = screen.getByLabelText("Wortschatz 2 markieren").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Löschen" }));
    await screen.findByText("1 markiert");
    expect(exportHref()).toBe("/api/export/csv?lesson=e1");
  });

  it("blocks the export above the lesson limit", async () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `m${i}`, name: `L${i}`, _count: { vocabs: 1 } }));
    fetchMock.mockImplementation(() => Promise.resolve(json([{ ...textbooks[0], lessons: many }])));
    render(<AdminHome />);
    await screen.findByLabelText("L0 markieren", {}, { timeout: 20_000 });
    fireEvent.click(screen.getByRole("button", { name: "Alle markieren" }));
    expect(screen.getByText(/höchstens 200 Lektionen/)).toBeInTheDocument();
    expect(exportHref()).toBeNull();
    expect(screen.getByRole("button", { name: "CSV exportieren" })).toBeDisabled();
  }, 30_000); // 201 Lektionen zu rendern ist in jsdom langsam
});

describe("AdminHome lesson release (ALE-91)", () => {
  const fetchMock = vi.fn();
  const books = [
    {
      id: "t1",
      name: "Latein",
      language: "latein",
      layoutHint: "",
      lessons: [
        { id: "l1", name: "Frei", releasedToAll: true, _count: { vocabs: 3, releases: 0 } },
        { id: "l2", name: "Neu", releasedToAll: false, _count: { vocabs: 2, releases: 2, classReleases: 0 } },
        { id: "l3", name: "Klasse", releasedToAll: false, _count: { vocabs: 1, releases: 1, classReleases: 2 } },
        { id: "l4", name: "Eine Klasse", releasedToAll: false, _count: { vocabs: 1, releases: 0, classReleases: 1 } },
        { id: "l5", name: "Zu", releasedToAll: false, _count: { vocabs: 1, releases: 0, classReleases: 0 } },
      ],
    },
  ];
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(json(books)));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the release state and links to the user management", async () => {
    render(<AdminHome />);
    expect(await screen.findByTestId("release-l1")).toHaveTextContent("für alle frei");
    expect(screen.getByTestId("release-l2")).toHaveTextContent("gesperrt, für 2 einzeln frei");
    expect(screen.getByTestId("release-l3")).toHaveTextContent("gesperrt, für 2 Klassen und für 1 einzeln frei");
    expect(screen.getByTestId("release-l4")).toHaveTextContent("gesperrt, für 1 Klasse frei");
    expect(screen.getByTestId("release-l5")).toHaveTextContent(/· gesperrt$/);
    expect(screen.getByRole("link", { name: "Benutzer verwalten" })).toHaveAttribute("href", "/admin/benutzer");
    expect(screen.getByRole("link", { name: "Klassen verwalten" })).toHaveAttribute("href", "/admin/klassen");
  });

  it("releases a locked lesson to everyone and locks a released one", async () => {
    render(<AdminHome />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Für alle freigeben" }))[0]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l2", expect.objectContaining({ method: "PUT", body: JSON.stringify({ releasedToAll: true }) })));
    const confirmMock = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirmMock);
    fireEvent.click(screen.getByRole("button", { name: "Sperren" }));
    expect(confirmMock.mock.calls[0][0]).toMatch(/„Frei“ für alle sperren.*keine Klassen- oder Einzelfreigabe.*Lernstand bleibt erhalten/);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/lessons/l1")).toEqual([]);
    confirmMock.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Sperren" }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", expect.objectContaining({ method: "PUT", body: JSON.stringify({ releasedToAll: false }) })));
  });
});
