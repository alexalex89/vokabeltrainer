import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Home } from "@/components/home/home";
import { DesignProvider } from "@/components/design/design-provider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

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

describe("Home in the designs (ALE-89)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the streak prominently with a flame in Bunt", async () => {
    fetchMock.mockResolvedValue(json(overview({ current: 5, longest: 5, practicedToday: false })));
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
    fetchMock.mockResolvedValue(json(overview({ current: 0, longest: 0, practicedToday: false })));
    render(<Home />);
    expect(screen.getByRole("tab", { name: "Latein" })).toHaveAttribute("data-language", "latein");
    expect(screen.getByRole("tab", { name: "Englisch" })).toHaveAttribute("data-language", "englisch");
  });

  it("offers the design choice even when loading fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<Home />);
    expect(await screen.findByRole("radiogroup", { name: "Design" })).toBeInTheDocument();
  });
});
