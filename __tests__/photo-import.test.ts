import { describe, it, expect, vi } from "vitest";
import {
  buildSchema,
  buildPrompt,
  mapItems,
  extractVocabsFromImage,
  PhotoImportError,
  DEFAULT_OPENAI_MODEL,
  OPENAI_URL,
} from "@/lib/photo-import";

type JsonSchema = {
  type: string | string[];
  additionalProperties?: boolean;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
};

function assertStrict(schema: JsonSchema, path = "$") {
  if (schema.type === "object") {
    expect(schema.additionalProperties, `${path} additionalProperties`).toBe(false);
    expect([...(schema.required ?? [])].sort(), `${path} required`).toEqual(Object.keys(schema.properties ?? {}).sort());
    for (const [k, v] of Object.entries(schema.properties ?? {})) assertStrict(v, `${path}.${k}`);
  }
  if (schema.items) assertStrict(schema.items, `${path}[]`);
}

describe("buildSchema", () => {
  for (const language of ["latein", "englisch", "franzoesisch"] as const) {
    it(`${language}: root object with vokabeln array, strict on all levels`, () => {
      const schema = buildSchema(language) as unknown as JsonSchema;
      expect(schema.type).toBe("object");
      expect(schema.properties?.vokabeln.type).toBe("array");
      assertStrict(schema);
    });

    it(`${language}: beispiel is optional (nullable)`, () => {
      const item = (buildSchema(language) as unknown as JsonSchema).properties!.vokabeln.items!;
      expect(item.properties!.beispiel.type).toEqual(["string", "null"]);
    });
  }
});

describe("buildPrompt", () => {
  it("includes the textbook layout hint", () => {
    expect(buildPrompt("latein", "Spalte 1 Latein, Spalte 2 Deutsch, Spalte 3 Beispiel")).toContain(
      "Spalte 1 Latein, Spalte 2 Deutsch, Spalte 3 Beispiel",
    );
  });

  it("asks only for forms printed on the photo in Latin, stem forms without the lemma (ALE-86)", () => {
    const p = buildPrompt("latein", "");
    expect(p).toMatch(/nur, wenn sie auf dem Foto stehen/);
    expect(p).toMatch(/Ergänze keine Formen/);
    expect(p).toMatch(/ohne das Lemma/);
    expect(p).toMatch(/voll ausschreiben/);
  });

  it("tells the schema not to add Latin forms that are not printed", () => {
    const item = buildSchema("latein").properties.vokabeln.items as unknown as { properties: Record<string, { description?: string }> };
    expect(item.properties.stammformen.description).toMatch(/nur wenn auf dem Foto/i);
    expect(item.properties.genitiv.description).toMatch(/nur wenn auf dem Foto/i);
  });

  it("leaves the English prompt unchanged", () => {
    expect(buildPrompt("englisch", "Layout")).toBe(
      [
        "Du extrahierst Vokabeln (Englisch–Deutsch) aus dem Foto einer Schulbuch-Vokabelseite.",
        "Übernimm jede Vokabel der Seite genau einmal, in der Reihenfolge des Buchs. Erfinde nichts; unleserliche Einträge lässt du weg.",
        "Bedeutungen sind die deutschen Übersetzungen. Beispielsätze, Wendungen und Erläuterungen gehören ausschließlich in 'beispiel'.",
        "Unregelmäßige Verben: Simple Past und Past Participle angeben; alternative Formen mit '/' trennen.",
        "Seitenlayout dieses Schulbuchs: Layout",
      ].join("\n"),
    );
  });
});

describe("French (ALE-97)", () => {
  it("prompt asks for the exact spelling with accents and no invented genus", () => {
    const p = buildPrompt("franzoesisch", "");
    expect(p).toMatch(/Französisch–Deutsch/);
    expect(p).toMatch(/Akzenten/);
    expect(p).toMatch(/Genus m\/f nur, wenn das Buch es eigens angibt/);
  });

  it("schema allows only m/f as genus", () => {
    const item = buildSchema("franzoesisch").properties.vokabeln.items as unknown as { properties: Record<string, { enum?: unknown[] }> };
    expect(item.properties.genus.enum).toEqual(["m", "f", null]);
    expect(Object.keys(item.properties)).not.toContain("stammformen");
  });

  it("maps French items, genus only for nouns", () => {
    const { drafts, skipped } = mapItems("franzoesisch", [
      { franzoesisch: "l’école", bedeutungen: ["die Schule"], wortart: "substantiv", genus: "f", beispiel: null },
      { franzoesisch: "être", bedeutungen: ["sein"], wortart: "verb", genus: "m", beispiel: "Je suis là." },
      { franzoesisch: "le livre", bedeutungen: ["das Buch"], wortart: "substantiv", genus: "n", beispiel: null },
    ]);
    expect(drafts).toEqual([
      expect.objectContaining({ term: "l’école", wordType: "noun", genus: "f" }),
      expect.objectContaining({ term: "être", wordType: "verb", genus: null, example: "Je suis là." }),
    ]);
    expect(skipped).toEqual([expect.stringMatching(/kein Neutrum/)]);
  });
});

describe("mapItems", () => {
  it("maps Latin items and drops fields that do not fit the word type", () => {
    const { drafts } = mapItems("latein", [
      { latein: "servus", bedeutungen: ["Sklave"], wortart: "substantiv", stammformen: "x", genitiv: "servī", genus: "m", beispiel: null },
      { latein: "laudāre", bedeutungen: ["loben"], wortart: "verb", stammformen: "laudō, laudāvī, laudātum", genitiv: "y", genus: null, beispiel: "Te laudo." },
    ]);
    expect(drafts[0]).toMatchObject({ term: "servus", wordType: "noun", stemForms: null, genitive: "servī", genus: "m" });
    expect(drafts[1]).toMatchObject({ term: "laudāre", wordType: "verb", stemForms: "laudō, laudāvī, laudātum", genitive: null, example: "Te laudo." });
  });

  it("maps English irregular verbs", () => {
    const { drafts } = mapItems("englisch", [
      { englisch: "to be", bedeutungen: ["sein"], wortart: "verb", unregelmaessig: true, simple_past: "was/were", past_participle: "been", beispiel: null },
      { englisch: "dog", bedeutungen: ["Hund"], wortart: "substantiv", unregelmaessig: false, simple_past: "x", past_participle: "y", beispiel: null },
    ]);
    expect(drafts[0]).toMatchObject({ term: "to be", irregular: true, simplePast: "was/were", pastParticiple: "been" });
    expect(drafts[1]).toMatchObject({ term: "dog", irregular: false, simplePast: null, pastParticiple: null });
  });

  it("skips invalid items instead of failing", () => {
    const { drafts, skipped } = mapItems("latein", [
      { latein: "", bedeutungen: ["x"], wortart: "sonstige", stammformen: null, genitiv: null, genus: null, beispiel: null },
    ]);
    expect(drafts).toEqual([]);
    expect(skipped).toHaveLength(1);
  });
});

function okResponse(content: unknown) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content), refusal: null } }] }), { status: 200 });
}

const base = { image: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg", language: "latein" as const, layoutHint: "Drei Spalten" };

describe("extractVocabsFromImage", () => {
  it("fails with 503 when no API key is configured", async () => {
    await expect(extractVocabsFromImage({ ...base, apiKey: undefined })).rejects.toMatchObject({ status: 503 });
  });

  it("sends a strict json_schema request with the image and returns drafts", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      okResponse({ vokabeln: [{ latein: "et", bedeutungen: ["und"], wortart: "sonstige", stammformen: null, genitiv: null, genus: null, beispiel: null }] }),
    );
    const { drafts } = await extractVocabsFromImage({ ...base, apiKey: "k", fetchImpl });

    expect(drafts).toEqual([expect.objectContaining({ term: "et", meanings: ["und"] })]);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(OPENAI_URL);
    expect(init.headers.Authorization).toBe("Bearer k");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body);
    expect(body.model).toBe(DEFAULT_OPENAI_MODEL);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.messages[0].content).toContain("Drei Spalten");
    const image = body.messages[1].content.find((c: { type: string }) => c.type === "image_url");
    expect(image.image_url.url).toBe("data:image/jpeg;base64,AQID");
    expect(image.image_url.detail).toBe("high");
  });

  it("uses a configured model", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(okResponse({ vokabeln: [] }));
    await extractVocabsFromImage({ ...base, apiKey: "k", model: "other-model", fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).model).toBe("other-model");
  });

  it("maps HTTP errors, refusals, invalid JSON and network errors to PhotoImportError", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cases = [
      new Response("nope", { status: 401 }),
      new Response(JSON.stringify({ choices: [{ message: { content: null, refusal: "nein" } }] })),
      new Response(JSON.stringify({ choices: [{ message: { content: "{kaputt" } }] })),
      new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] })),
    ];
    for (const res of cases) {
      await expect(extractVocabsFromImage({ ...base, apiKey: "k", fetchImpl: vi.fn().mockResolvedValue(res) })).rejects.toBeInstanceOf(
        PhotoImportError,
      );
    }
    await expect(
      extractVocabsFromImage({ ...base, apiKey: "k", fetchImpl: vi.fn().mockRejectedValue(new TypeError("fetch failed")) }),
    ).rejects.toMatchObject({ status: 502 });
  });
});
