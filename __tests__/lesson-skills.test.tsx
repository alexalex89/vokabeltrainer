import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { LessonSkills } from "@/components/admin/lesson-skills";

/** ALE-100: Grammatik einer Latein-Lektion anhaken; jeder Haken wird sofort gespeichert. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("LessonSkills", () => {
  const fetchMock = vi.fn();
  let saved: string[] = [];
  beforeEach(() => {
    saved = ["subst.nom-akk"];
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const m = url.match(/\/skills\/(.+)$/);
      if (m) {
        const key = decodeURIComponent(m[1]);
        saved = init?.method === "PUT" ? [...saved, key] : saved.filter((k) => k !== key);
      }
      return json({ skills: saved });
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows all skills grouped, the ticked ones checked, and the topics they unlock", async () => {
    render(<LessonSkills lessonId="l1" />);
    expect(await screen.findByRole("checkbox", { name: "Nominativ und Akkusativ" })).toBeChecked();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/lessons/l1/skills");
    expect(screen.getAllByRole("checkbox")).toHaveLength(19);
    // ALE-103: Satzlehre als eigene Gruppe
    expect(within(screen.getByRole("group", { name: "Satzlehre" })).getAllByRole("checkbox").map((c) => c.closest("label")!.textContent)).toEqual([
      "Subjekt und Prädikat (Kongruenz)",
      "Akkusativ-Objekt",
      "Dativ-Objekt",
    ]);
    expect(screen.queryByTestId("lesson-skill-sentences")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Substantive: Deklinationen" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Verben: unregelmäßig" })).getByRole("checkbox", { name: "esse und posse (alle Personen)" })).not.toBeChecked();
    expect(screen.getByTestId("lesson-skill-topics")).toHaveTextContent("Themen allein mit dieser Lektion: Nominativ/Akkusativ, Alles gemischt.");
    expect(screen.getByText(/ist für ihre Lernenden noch alles frei/)).toBeInTheDocument();
  });

  it("ALE-103: names the sentence exercises the ticks unlock on their own", async () => {
    saved = ["subst.nom", "subst.akk", "verb.3p", "satz.subjekt-praedikat", "satz.akk-objekt", "satz.dat-objekt"];
    render(<LessonSkills lessonId="l1" />);
    expect(await screen.findByTestId("lesson-skill-sentences")).toHaveTextContent(
      "Satzübungen allein mit dieser Lektion: Prädikat und Numerus, Akkusative markieren, Satzglieder zuordnen. Eine Satz-Fertigkeit wirkt erst, wenn auch ihre Formen frei sind",
    );
  });

  it("saves every tick right away (PUT) and untick (DELETE)", async () => {
    render(<LessonSkills lessonId="l1" />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Dativ (Sg. und Pl.)" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Dativ (Sg. und Pl.)" })).toBeChecked());
    expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1/skills/subst.dat", expect.objectContaining({ method: "PUT" }));
    expect(screen.getByTestId("lesson-skill-topics")).toHaveTextContent("Dativ, Nominativ/Akkusativ, Alles gemischt");

    fireEvent.click(screen.getByRole("checkbox", { name: "Nominativ und Akkusativ" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Nominativ und Akkusativ" })).not.toBeChecked());
    expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1/skills/subst.nom-akk", expect.objectContaining({ method: "DELETE" }));
  });

  it("explains when the ticks alone give no topic", async () => {
    saved = ["subst.dekl-a"];
    render(<LessonSkills lessonId="l1" />);
    expect(await screen.findByTestId("lesson-skill-topics")).toHaveTextContent("keine (Kasus bzw. Person fehlt)");
  });
});
