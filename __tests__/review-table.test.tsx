import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { ReviewTable } from "@/components/admin/review-table";
import type { VocabDraft } from "@/lib/types";

const draft = (over: Partial<VocabDraft>): VocabDraft => ({
  term: "",
  meanings: [],
  wordType: "other",
  stemForms: null,
  genitive: null,
  genus: null,
  irregular: false,
  simplePast: null,
  pastParticiple: null,
  example: null,
  ...over,
});

describe("ReviewTable", () => {
  const drafts = [
    draft({ term: "servus", meanings: ["Sklave"], wordType: "noun", genitive: "servī", genus: "m" }),
    draft({ term: "et", meanings: ["und"] }),
    draft({ term: "laudāre", meanings: ["loben"], wordType: "verb", stemForms: "laudō, laudāvī, laudātum", example: "Te laudo." }),
  ];

  it("saves nothing until the user clicks save, then sends the corrected rows", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ReviewTable language="latein" drafts={drafts} notes={["Übersprungen: x"]} onSave={onSave} onCancel={() => {}} />);

    expect(screen.getByText("Übersprungen: x")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    const rows = screen.getAllByTestId("review-row");
    fireEvent.change(within(rows[0]).getByLabelText("Bedeutungen"), { target: { value: "Sklave, Diener" } });
    fireEvent.click(within(rows[1]).getByText("Entfernen"));
    fireEvent.click(screen.getByText("2 Vokabeln speichern"));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const items = onSave.mock.calls[0][0];
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ term: "servus", meanings: "Sklave, Diener", genitive: "servī", genus: "m" });
    expect(items[1]).toMatchObject({ term: "laudāre", stemForms: "laudō, laudāvī, laudātum", example: "Te laudo.", genitive: null });
  });

  it("drops fields that do not fit the word type when it changes", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ReviewTable language="latein" drafts={[drafts[0]]} onSave={onSave} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Wortart"), { target: { value: "other" } });
    fireEvent.click(screen.getByText("1 Vokabeln speichern"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0][0]).toMatchObject({ wordType: "other", genitive: null, genus: null });
  });

  it("shows server errors and keeps the rows", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("Eintrag 1: Bedeutung fehlt"));
    render(<ReviewTable language="latein" drafts={[drafts[1]]} onSave={onSave} onCancel={() => {}} />);
    fireEvent.click(screen.getByText("1 Vokabeln speichern"));
    expect(await screen.findByText("Eintrag 1: Bedeutung fehlt")).toBeInTheDocument();
    expect(screen.getAllByTestId("review-row")).toHaveLength(1);
  });

  it("shows English irregular verb fields", () => {
    render(
      <ReviewTable
        language="englisch"
        drafts={[draft({ term: "to go", meanings: ["gehen"], wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone" })]}
        onSave={vi.fn()}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByLabelText("Simple Past")).toHaveValue("went");
    expect(screen.getByLabelText("Past Participle")).toHaveValue("gone");
  });
});
