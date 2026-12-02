import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { ClassAdmin } from "@/components/admin/class-admin";

/** Klassenverwaltung (ALE-97). Nur Platzhalter-Namen. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const classes = [
  { id: "ka", name: "Klasse A", languages: ["latein"], userCount: 2, lessonIds: ["l2"] },
  { id: "kb", name: "Klasse B", languages: [], userCount: 0, lessonIds: [] },
];
const textbooks = [
  {
    id: "t1",
    name: "Buch L",
    language: "latein",
    lessons: [
      { id: "l1", name: "L1", releasedToAll: true },
      { id: "l2", name: "L2", releasedToAll: false },
      { id: "l3", name: "L3", releasedToAll: false },
    ],
  },
  { id: "t2", name: "Buch F", language: "franzoesisch", lessons: [{ id: "f1", name: "F1", releasedToAll: false }] },
];

const fetchMock = vi.fn();
const confirmMock = vi.fn();
const promptMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  confirmMock.mockReset();
  promptMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/classes" && !init?.method) return Promise.resolve(json(classes));
    if (url === "/api/textbooks") return Promise.resolve(json(textbooks));
    if (url === "/api/classes" && init?.method === "POST") return Promise.resolve(json({ id: "kc" }, 201));
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("confirm", confirmMock);
  vi.stubGlobal("prompt", promptMock);
});
afterEach(() => vi.unstubAllGlobals());

const sent = (method: string) => fetchMock.mock.calls.filter(([, init]) => init?.method === method).map(([url, init]) => [url, init?.body ?? null]);

describe("ClassAdmin", () => {
  it("shows subjects and only the lessons of the class subjects; released to all stays checked and locked", async () => {
    render(<ClassAdmin />);
    const a = await screen.findByTestId("class-ka");
    expect(within(a).getByRole("checkbox", { name: "Latein" })).toBeChecked();
    expect(within(a).getByRole("checkbox", { name: "Französisch" })).not.toBeChecked();
    expect(within(a).getByRole("checkbox", { name: /L1/ })).toBeChecked();
    expect(within(a).getByRole("checkbox", { name: /L1/ })).toBeDisabled();
    expect(within(a).getByRole("checkbox", { name: "L2" })).toBeChecked();
    expect(within(a).getByRole("checkbox", { name: "L3" })).not.toBeChecked();
    expect(within(a).queryByRole("checkbox", { name: "F1" })).not.toBeInTheDocument();
    expect(within(a).getByText(/2 Benutzer/)).toBeInTheDocument();
    expect(within(screen.getByTestId("class-kb")).getByText("Wähle zuerst die Fächer der Klasse.")).toBeInTheDocument();
  });

  it("releases and revokes lessons for the class", async () => {
    render(<ClassAdmin />);
    const a = await screen.findByTestId("class-ka");
    fireEvent.click(within(a).getByRole("checkbox", { name: "L3" }));
    await waitFor(() => expect(sent("PUT")).toEqual([["/api/lessons/l3/class-releases/ka", null]]));
    fireEvent.click(within(a).getByRole("checkbox", { name: "L2" }));
    await waitFor(() => expect(sent("DELETE")).toEqual([["/api/lessons/l2/class-releases/ka", null]]));
  });

  it("locks the class while a change is running, so a second click cannot work on a stale subject list", async () => {
    let finish: (r: Response) => void = () => {};
    render(<ClassAdmin />);
    const a = await screen.findByTestId("class-ka");
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (finish = r)));
    fireEvent.click(within(a).getByRole("checkbox", { name: "Englisch" }));
    expect(within(a).getByRole("checkbox", { name: "Französisch" })).toBeDisabled();
    expect(within(a).getByRole("checkbox", { name: "L3" })).toBeDisabled();
    finish(new Response(null, { status: 204 }));
    await waitFor(() => expect(within(screen.getByTestId("class-ka")).getByRole("checkbox", { name: "Französisch" })).toBeEnabled());
  });

  it("changes the subjects", async () => {
    render(<ClassAdmin />);
    const a = await screen.findByTestId("class-ka");
    fireEvent.click(within(a).getByRole("checkbox", { name: "Französisch" }));
    await waitFor(() => expect(sent("PUT")).toEqual([["/api/classes/ka", JSON.stringify({ languages: ["latein", "franzoesisch"] })]]));
    fireEvent.click(within(a).getByRole("checkbox", { name: "Latein" }));
    await waitFor(() => expect(sent("PUT").at(-1)).toEqual(["/api/classes/ka", JSON.stringify({ languages: [] })]));
  });

  it("creates, renames and deletes classes; deleting asks first and names the affected users", async () => {
    render(<ClassAdmin />);
    await screen.findByTestId("class-ka");
    fireEvent.change(screen.getByRole("textbox", { name: "Name der Klasse" }), { target: { value: "Klasse C" } });
    fireEvent.click(screen.getByRole("button", { name: "Klasse anlegen" }));
    await waitFor(() => expect(sent("POST")).toEqual([["/api/classes", JSON.stringify({ name: "Klasse C" })]]));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Name der Klasse" })).toHaveValue(""));

    promptMock.mockReturnValue("Klasse D");
    fireEvent.click(within(screen.getByTestId("class-ka")).getByRole("button", { name: "Umbenennen" }));
    await waitFor(() => expect(sent("PUT")).toEqual([["/api/classes/ka", JSON.stringify({ name: "Klasse D" })]]));

    confirmMock.mockReturnValue(false);
    fireEvent.click(within(screen.getByTestId("class-ka")).getByRole("button", { name: "Löschen" }));
    expect(confirmMock.mock.calls[0][0]).toMatch(/„Klasse A“ löschen\? 2 Benutzer sind danach ohne Klasse.*Lernstand bleibt erhalten/);
    expect(sent("DELETE")).toEqual([]);
    confirmMock.mockReturnValue(true);
    fireEvent.click(within(screen.getByTestId("class-ka")).getByRole("button", { name: "Löschen" }));
    await waitFor(() => expect(sent("DELETE")).toEqual([["/api/classes/ka", null]]));
  });

  it("keeps the name and shows the error when creating fails", async () => {
    render(<ClassAdmin />);
    await screen.findByTestId("class-ka");
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "POST"
          ? json({ error: "Validation error", details: "Eine Klasse mit diesem Namen gibt es schon." }, 400)
          : json(url === "/api/textbooks" ? textbooks : classes),
      ),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Name der Klasse" }), { target: { value: "Klasse A" } });
    fireEvent.click(screen.getByRole("button", { name: "Klasse anlegen" }));
    expect(await screen.findByText(/gibt es schon/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name der Klasse" })).toHaveValue("Klasse A");
  });
});
