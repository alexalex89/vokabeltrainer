import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { UserList } from "@/components/admin/user-list";
import { UserDetail } from "@/components/admin/user-detail";

/** Benutzerverwaltung (ALE-91). Nur Platzhalter-Namen. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const users = [
  { id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand", legacy: true, isAdmin: false, className: null, vocabs: 5, due: 2, lastPracticedAt: "2026-11-28T10:00:00Z", hasProgress: true },
  // 23:30 UTC am 28.11. ist in Berlin schon der 29.11.
  { id: "u1", remoteUser: "user-a", displayName: "Name A", legacy: false, isAdmin: false, className: "Klasse A", vocabs: 5, due: 3, lastPracticedAt: "2026-11-28T23:30:00Z", hasProgress: true },
  { id: "u2", remoteUser: "user-b", displayName: "user-b", legacy: false, isAdmin: false, className: null, vocabs: 4, due: 4, lastPracticedAt: null, hasProgress: false },
];

const stats = { streak: { current: 0, longest: 0, practicedToday: false }, totals: { attempts: 0, correct: 0 }, recent: { attempts: 0, correct: 0 }, days: [], lessons: [] };
const detail = {
  id: "u1",
  remoteUser: "user-a",
  displayName: "Name A",
  legacy: false,
  isAdmin: false,
  classId: "ka",
  classes: [
    { id: "ka", name: "Klasse A" },
    { id: "kb", name: "Klasse B" },
  ],
  textbooks: [
    {
      id: "t",
      name: "Buch",
      language: "latein",
      lessons: [
        { id: "l1", name: "Frei", releasedToAll: true, defaultVisible: true, override: null },
        { id: "l2", name: "Einzeln", releasedToAll: false, defaultVisible: false, override: "granted" },
        { id: "l3", name: "Zu", releasedToAll: false, defaultVisible: false, override: null },
        { id: "l4", name: "Gesperrt", releasedToAll: true, defaultVisible: true, override: "denied" },
      ],
    },
  ],
  grammar: { all: false, unassigned: [], skills: [{ key: "subst.nom-akk", label: "Nominativ und Akkusativ" }] },
};

const fetchMock = vi.fn();
const confirmMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  confirmMock.mockReset();
  push.mockReset();
  fetchMock.mockImplementation((url: string) => {
    if (url === "/api/users") return Promise.resolve(json(users));
    if (url.startsWith("/api/users/u1/stats") || url.startsWith("/api/users/legacy/stats")) return Promise.resolve(json(stats));
    if (url === "/api/users/u1") return Promise.resolve(json(detail));
    if (url === "/api/users/legacy") return Promise.resolve(json({ ...detail, id: "legacy", remoteUser: null, displayName: "Bisheriger Lernstand", legacy: true }));
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("confirm", confirmMock);
});
afterEach(() => vi.unstubAllGlobals());

const calls = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method).map(([url]) => url);

describe("UserList", () => {
  it("lists users with vocabs, due cards and last practice as Berlin date", async () => {
    render(<UserList />);
    expect(await screen.findByRole("link", { name: "Name A" })).toHaveAttribute("href", "/admin/benutzer/u1");
    expect(screen.getByText("user-a")).toBeInTheDocument();
    expect(screen.getByTestId("summary-u1")).toHaveTextContent("KlasseKlasse AVokabeln5fällig3zuletzt geübt29.11.2026");
    expect(screen.getByTestId("summary-u2")).toHaveTextContent("Klassekeine");
    expect(screen.getByTestId("summary-u2")).toHaveTextContent("noch nie");
    expect(screen.getByRole("link", { name: "Klassen verwalten" })).toHaveAttribute("href", "/admin/klassen");
  });

  it("resets all only after a confirmation that says it cannot be undone", async () => {
    render(<UserList />);
    const button = await screen.findByRole("button", { name: "Lernstand aller zurücksetzen" });
    confirmMock.mockReturnValue(false);
    fireEvent.click(button);
    expect(confirmMock.mock.calls[0][0]).toMatch(/nicht rückgängig/);
    expect(calls("DELETE")).toEqual([]);

    confirmMock.mockReturnValue(true);
    fireEvent.click(button);
    await waitFor(() => expect(calls("DELETE")).toEqual(["/api/users/progress"]));
  });

  it("assigns the previous shared progress only to users without own progress", async () => {
    render(<UserList />);
    const select = await screen.findByLabelText("Benutzer für den bisherigen Lernstand");
    expect([...(select as HTMLSelectElement).options].map((o) => o.value)).toEqual(["", "u2"]);
    fireEvent.change(select, { target: { value: "u2" } });
    confirmMock.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Zuordnen" }));
    await waitFor(() => expect(calls("POST")).toEqual(["/api/users/u2/legacy"]));
  });
});

describe("UserDetail", () => {
  it("ALE-100: shows the unlocked grammar read-only, or why everything is free", async () => {
    const { unmount } = render(<UserDetail userId="u1" />);
    const card = await screen.findByTestId("user-grammar");
    expect(card).toHaveTextContent("Nominativ und Akkusativ");
    expect(within(card).queryByRole("checkbox")).not.toBeInTheDocument();
    unmount();
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(json(url === "/api/users/u1" ? { ...detail, grammar: { all: true, unassigned: ["Frei", "Einzeln"], skills: [] } } : stats)),
    );
    render(<UserDetail userId="u1" />);
    expect(await screen.findByTestId("user-grammar")).toHaveTextContent("Alles frei (Übergang): Diese freigegebenen Latein-Lektionen haben noch keine Grammatik: Frei, Einzeln.");
  });

  it("shows the effective release and overrides it per lesson (ALE-97)", async () => {
    render(<UserDetail userId="u1" />);
    const zu = (await screen.findByRole("combobox", { name: "Freigabe Zu" })) as HTMLSelectElement;
    expect([...zu.options].map((o) => o.textContent)).toEqual(["wie Klasse (gesperrt)", "immer frei", "immer gesperrt"]);
    expect(zu.value).toBe("");
    expect(screen.getByTestId("visible-l1")).toHaveTextContent("frei");
    expect(screen.getByTestId("visible-l2")).toHaveTextContent("frei");
    expect(screen.getByTestId("visible-l3")).toHaveTextContent("gesperrt");
    expect(screen.getByTestId("visible-l4")).toHaveTextContent("gesperrt");
    expect((screen.getByRole("combobox", { name: "Freigabe Gesperrt" }) as HTMLSelectElement).value).toBe("denied");

    fireEvent.change(zu, { target: { value: "granted" } });
    await waitFor(() => expect(calls("PUT")).toEqual(["/api/lessons/l3/releases/u1"]));
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")?.[1].body).toBe(JSON.stringify({ granted: true }));
    fireEvent.change(screen.getByRole("combobox", { name: "Freigabe Frei" }), { target: { value: "denied" } });
    await waitFor(() => expect(calls("PUT")).toEqual(["/api/lessons/l3/releases/u1", "/api/lessons/l1/releases/u1"]));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")[1][1].body).toBe(JSON.stringify({ granted: false }));
    fireEvent.change(screen.getByRole("combobox", { name: "Freigabe Einzeln" }), { target: { value: "" } });
    await waitFor(() => expect(calls("DELETE")).toEqual(["/api/lessons/l2/releases/u1"]));
  });

  it("assigns a class or none (ALE-97)", async () => {
    render(<UserDetail userId="u1" />);
    const select = (await screen.findByRole("combobox", { name: "Klasse" })) as HTMLSelectElement;
    expect(select.value).toBe("ka");
    expect([...select.options].map((o) => o.textContent)).toEqual(["Keine Klasse", "Klasse A", "Klasse B"]);
    fireEvent.change(select, { target: { value: "kb" } });
    await waitFor(() => expect(calls("PUT")).toEqual(["/api/users/u1"]));
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")?.[1].body).toBe(JSON.stringify({ classId: "kb" }));
    fireEvent.change(select, { target: { value: "" } });
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")[1][1].body).toBe(JSON.stringify({ classId: null })));
  });

  it("shows this user's statistics", async () => {
    render(<UserDetail userId="u1" />);
    await waitFor(() => expect(fetchMock.mock.calls.map(([u]) => u)).toContain("/api/users/u1/stats?language=latein&days=30"));
  });

  it("resets only after a confirmation that says it cannot be undone", async () => {
    render(<UserDetail userId="u1" />);
    const button = await screen.findByRole("button", { name: "Lernstand zurücksetzen" });
    confirmMock.mockReturnValue(false);
    fireEvent.click(button);
    expect(confirmMock.mock.calls[0][0]).toMatch(/„Name A“.*nicht rückgängig/);
    expect(calls("DELETE")).toEqual([]);
    confirmMock.mockReturnValue(true);
    fireEvent.click(button);
    await waitFor(() => expect(calls("DELETE")).toEqual(["/api/users/u1/progress"]));
  });

  it("warns that the previous progress cannot be assigned after deleting it", async () => {
    render(<UserDetail userId="legacy" />);
    const button = await screen.findByRole("button", { name: "Bisherigen Lernstand löschen" });
    expect(screen.queryByText("Freigegebene Lektionen")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Klasse" })).not.toBeInTheDocument();
    confirmMock.mockReturnValue(true);
    fireEvent.click(button);
    expect(confirmMock.mock.calls[0][0]).toMatch(/keinem Benutzer mehr zugeordnet.*nicht rückgängig/);
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/benutzer"));
  });
});
