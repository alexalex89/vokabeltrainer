import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Home } from "@/components/home/home";

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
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
    fetchMock.mockResolvedValue(json(overview({ current: 2, longest: 4, practicedToday: false })));
    render(<Home />);
    const line = await screen.findByTestId("home-streak");
    expect(line).toHaveTextContent("Lernserie: 2 Tage – heute noch üben!");
    expect(screen.getByRole("link", { name: "Statistik" })).toHaveAttribute("href", "/statistik");
  });

  it("invites to start a new streak after a broken one", async () => {
    fetchMock.mockResolvedValue(json(overview({ current: 0, longest: 4, practicedToday: false })));
    render(<Home />);
    expect(await screen.findByTestId("home-streak")).toHaveTextContent("Heute üben, um eine neue Lernserie zu starten.");
  });

  it("hides the streak line before the first practice", async () => {
    fetchMock.mockResolvedValue(json(overview({ current: 0, longest: 0, practicedToday: false }, 3)));
    render(<Home />);
    await screen.findByText("Karteikasten");
    expect(screen.queryByTestId("home-streak")).not.toBeInTheDocument();
  });

  it("offers to add vocabs only to admins (ALE-90)", async () => {
    fetchMock.mockImplementation(async () => json(overview({ current: 0, longest: 0, practicedToday: false })));
    const { unmount } = render(<Home />);
    expect(await screen.findByText(/Noch keine Vokabeln für Latein/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Jetzt Vokabeln anlegen" })).not.toBeInTheDocument();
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
});
