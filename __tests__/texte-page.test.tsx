import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const role = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(role.current === null ? {} : { "Remote-Role": role.current }),
}));

import TextePage from "@/app/texte/page";

/** ALE-105: Seite „Texte“ – Übersetzen für alle über den direkten Pfad, Erzeugen und Freigeben nur für Admins. */
const TEXT = {
  id: "t1",
  title: "Im Garten",
  translation: "Der Sklave lobt das Geschenk.",
  sentences: [
    [
      { form: "Servus", punct: "", footnote: null },
      { form: "donum", punct: "", footnote: 1 },
      { form: "laudat", punct: ".", footnote: null },
    ],
  ],
  footnotes: [{ n: 1, learningForm: "dōnum, dōnī n.", meanings: ["Geschenk"] }],
};
const w = (form: string, key: string | null, role: string, punct = "") => ({ form, wordId: form, key, role, clause: 1, punct });
const GENERATED = {
  textbookId: "tb",
  lessonIds: ["l1"],
  model: "m",
  unrestricted: false,
  content: { title: "Neu", translation: "Die Sklaven lobt.", sentences: [{ words: [w("Servi", "nom.pl", "subjekt"), w("laudat", "3sg", "praedikat", ".")] }] },
  check: { ok: false, issues: [{ sentence: 0, word: 1, message: "Kongruenz: Zum Subjekt „Servi“ gehört die 3. Person Plural, „laudat“ ist 3. Pers. Sg." }], footnotes: [], footnoteOf: [[null, null]] },
};

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string) => {
    if (url === "/api/texts") return json({ texts: [TEXT] });
    if (url === "/api/textbooks") return json([{ id: "tb", name: "Buch", language: "latein", lessons: [{ id: "l1", name: "Lektion 1" }] }]);
    if (url.startsWith("/api/texts/manage?")) return json({ texts: [] });
    if (url === "/api/texts/manage/generate") return json(GENERATED);
    return json({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function renderPage(r: string | null) {
  role.current = r;
  render(await TextePage());
}

describe("Texte page (ALE-105)", () => {
  it.each([null, "Vokabeln"])("lets role %j translate, without the admin area", async (r) => {
    await renderPage(r);
    await userEvent.click(await screen.findByRole("button", { name: "Im Garten" }));
    expect(screen.getByText(/Servus/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Fußnoten" })).getByText("dōnum, dōnī n.")).toBeInTheDocument();
    expect(screen.queryByText(TEXT.translation)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Texte erzeugen (Admin)" })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/texts"]);
  });

  it("reveals the model translation marked as Vorschlag and offers a self-assessment", async () => {
    await renderPage("Vokabeln");
    await userEvent.click(await screen.findByRole("button", { name: "Im Garten" }));
    await userEvent.type(screen.getByLabelText("Deine Übersetzung"), "Der Sklave lobt das Geschenk.");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag aufdecken" }));
    const proposal = screen.getByRole("region", { name: "Vorschlag" });
    expect(within(proposal).getByText(TEXT.translation)).toBeInTheDocument();
    const rate = within(proposal).getByRole("button", { name: "Teilweise" });
    expect(rate.className).toContain("min-h-11");
    await userEvent.click(rate);
    expect(rate).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/nicht gespeichert/)).toBeInTheDocument();
  });

  it("shows admins the generator; a text with errors cannot be released, but can be saved as draft", async () => {
    await renderPage("Admin");
    const admin = await screen.findByRole("region", { name: "Texte erzeugen (Admin)" });
    const generate = within(admin).getByRole("button", { name: "Text erzeugen" });
    expect(generate).toBeDisabled();
    await userEvent.click(await within(admin).findByRole("button", { name: "Lektion 1" }));
    await userEvent.click(generate);
    const preview = await within(admin).findByLabelText("Vorschau");
    expect(within(preview).getByText(/Kongruenz/)).toBeInTheDocument();
    expect(within(preview).getByRole("button", { name: "Freigeben" })).toBeDisabled();
    expect(within(preview).getByRole("button", { name: "Als Entwurf speichern" })).toBeEnabled();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === "/api/texts/manage/generate")![1].body);
    expect(body).toEqual({ textbookId: "tb", lessonIds: ["l1"] });
  });

  it("releases a text without errors via the API", async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/texts/manage/generate") return json({ ...GENERATED, check: { ok: true, issues: [], footnotes: [], footnoteOf: [[null, null]] } });
      if (url === "/api/texts/manage" && init?.method === "POST") return json({ id: "new" }, 201);
      if (url === "/api/textbooks") return json([{ id: "tb", name: "Buch", language: "latein", lessons: [{ id: "l1", name: "Lektion 1" }] }]);
      if (url.startsWith("/api/texts/manage?")) return json({ texts: [] });
      return json({ texts: [] });
    });
    await renderPage("Admin");
    const admin = await screen.findByRole("region", { name: "Texte erzeugen (Admin)" });
    await userEvent.click(await within(admin).findByRole("button", { name: "Lektion 1" }));
    await userEvent.click(within(admin).getByRole("button", { name: "Text erzeugen" }));
    await userEvent.click(within(await within(admin).findByLabelText("Vorschau")).getByRole("button", { name: "Freigeben" }));
    await waitFor(() => expect(within(admin).queryByLabelText("Vorschau")).not.toBeInTheDocument());
    const save = fetchMock.mock.calls.find((c) => c[0] === "/api/texts/manage" && c[1]?.method === "POST")!;
    expect(JSON.parse(save[1].body)).toMatchObject({ textbookId: "tb", lessonIds: ["l1"], status: "released", title: "Neu" });
  });
});
