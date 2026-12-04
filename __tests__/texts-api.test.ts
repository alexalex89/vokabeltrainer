import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { as, jsonReq, makeReq, params } from "./helpers";
import { fingerprint } from "@/lib/latin/classify";

const mockPrisma = vi.hoisted(() => ({
  textbook: { findUnique: vi.fn() },
  lesson: { findMany: vi.fn() },
  vocab: { findMany: vi.fn() },
  latinLexeme: { findMany: vi.fn(), upsert: vi.fn() },
  latinText: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  user: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET as LEARNER_TEXTS } from "@/app/api/texts/route";
import { GET as LIST, POST as SAVE } from "@/app/api/texts/manage/route";
import { POST as GENERATE } from "@/app/api/texts/manage/generate/route";
import { PATCH, DELETE } from "@/app/api/texts/manage/[id]/route";

/** ALE-105: Texte-API mit eigenen Beispielwörtern, ohne echten KI-Aufruf. */
const vocab = (id: string, lessonId: string, term: string, over: Record<string, unknown> = {}) => ({
  id,
  lessonId,
  term,
  meanings: ["x"],
  wordType: "other",
  stemForms: null,
  genitive: null,
  genus: null,
  irregular: false,
  simplePast: null,
  pastParticiple: null,
  ...over,
});
const VOCABS = [
  vocab("v-servus", "l1", "servus", { wordType: "noun", genitive: "servī", genus: "m", meanings: ["Sklave"] }),
  vocab("v-laudare", "l1", "laudāre", { wordType: "verb", stemForms: "laudō", meanings: ["loben"] }),
  vocab("v-et", "l1", "et", { meanings: ["und"] }),
  vocab("v-donum", "l2", "dōnum", { wordType: "noun", genitive: "dōnī", genus: "n", meanings: ["Geschenk"] }),
];
const LEXEMES: Record<string, { paradigm: string; stem: string; flags: string[] }> = {
  "v-servus": { paradigm: "decl-o", stem: "serv", flags: [] },
  "v-laudare": { paradigm: "conj-a", stem: "laud", flags: [] },
  "v-donum": { paradigm: "decl-o", stem: "don", flags: ["neuter"] },
};
const L1_SKILLS = ["subst.nom", "subst.akk", "subst.dekl-o", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat", "satz.akk-objekt"].map((skillKey) => ({ skillKey }));
const TEXTBOOK = { language: "latein", lessons: [{ id: "l1", skills: L1_SKILLS }, { id: "l2", skills: L1_SKILLS }] };

const w = (form: string, wordId: string | null, key: string | null, role: string, punct = "") => ({ form, wordId, key, role, clause: 1, punct });
const GOOD = { title: "Probe", translation: "Der Sklave lobt das Geschenk.", sentences: [{ words: [w("Servus", "v-servus", "nom.sg", "subjekt"), w("donum", "v-donum", "akk.sg", "akk-objekt"), w("laudat", "v-laudare", "3sg", "praedikat", ".")] }] };
const BAD = { ...GOOD, sentences: [{ words: [w("Servus", "v-servus", "nom.sg", "subjekt"), w("laudant", "v-laudare", "3pl", "praedikat", ".")] }] };
const row = (id: string, content: typeof GOOD, over: Record<string, unknown> = {}) => ({
  id,
  textbookId: "tb",
  lessonIds: ["l1"],
  title: content.title,
  sentences: content.sentences,
  translation: content.translation,
  status: "released",
  model: "m",
  createdAt: new Date("2026-12-01T10:00:00Z"),
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  ...over,
});

const LEARNER = as("user-a");
const ADMIN = as("admin-a", "Admin");

function setBook(vocabs = VOCABS) {
  mockPrisma.textbook.findUnique.mockResolvedValue(TEXTBOOK);
  mockPrisma.vocab.findMany.mockResolvedValue(vocabs);
  mockPrisma.latinLexeme.findMany.mockImplementation(({ where }: { where: { vocabId: { in: string[] } } }) =>
    Promise.resolve(
      vocabs
        .filter((v) => where.vocabId.in.includes(v.id) && LEXEMES[v.id])
        .map((v) => ({ vocabId: v.id, status: "ok", reason: null, ...LEXEMES[v.id], source: "auto", fingerprint: fingerprint(v) })),
    ),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.upsert.mockImplementation(({ where }: { where: { remoteUser: string } }) => Promise.resolve({ id: `id-${where.remoteUser}`, classId: null, schoolClass: null }));
  setBook();
});

describe("GET /api/texts (ALE-105)", () => {
  it("needs a Pangolin user like the other learning routes", async () => {
    expect((await LEARNER_TEXTS(makeReq("/api/texts"))).status).toBe(403);
  });

  it("lists only released texts whose lessons are all visible, without analyses or roles", async () => {
    mockPrisma.latinText.findMany.mockResolvedValue([row("t1", GOOD), row("t2", GOOD, { lessonIds: ["l1", "l2"] })]);
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    const res = await LEARNER_TEXTS(makeReq("/api/texts", LEARNER));
    expect(res.status).toBe(200);
    const { texts } = await res.json();
    expect(texts.map((t: { id: string }) => t.id)).toEqual(["t1"]);
    expect(texts[0].footnotes).toEqual([{ n: 1, learningForm: "dōnum, dōnī n.", meanings: ["Geschenk"] }]);
    expect(texts[0].sentences[0][1]).toEqual({ form: "donum", punct: "", footnote: 1 });
    expect(JSON.stringify(texts)).not.toMatch(/nom\.sg|subjekt|v-servus/);
    expect(mockPrisma.latinText.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "released" } }));
  });

  it("treats a deleted lesson as not visible", async () => {
    mockPrisma.latinText.findMany.mockResolvedValue([row("t1", GOOD, { lessonIds: ["l1", "gone"] })]);
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    expect((await (await LEARNER_TEXTS(makeReq("/api/texts", LEARNER))).json()).texts).toEqual([]);
  });

  it("hides a released text once the book no longer passes the check (vocab deleted, skill removed)", async () => {
    mockPrisma.latinText.findMany.mockResolvedValue([row("t1", GOOD)]);
    mockPrisma.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    setBook(VOCABS.filter((v) => v.id !== "v-donum"));
    expect((await (await LEARNER_TEXTS(makeReq("/api/texts", LEARNER))).json()).texts).toEqual([]);

    setBook();
    mockPrisma.textbook.findUnique.mockResolvedValue({ ...TEXTBOOK, lessons: [{ id: "l1", skills: L1_SKILLS.filter((s) => s.skillKey !== "subst.akk") }, TEXTBOOK.lessons[1]] });
    expect((await (await LEARNER_TEXTS(makeReq("/api/texts", LEARNER))).json()).texts).toEqual([]);
  });
});

describe("POST /api/texts/manage/generate (ALE-105)", () => {
  const fetchMock = vi.fn();
  const reply = (content: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    process.env.OPENAI_API_KEY = "test-key";
    delete process.env.OPENAI_MODEL;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("validates the body", async () => {
    expect((await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { textbookId: "tb", lessonIds: [] }, ADMIN))).status).toBe(400);
    expect((await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { lessonIds: ["l1"] }, ADMIN))).status).toBe(400);
    expect((await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { textbookId: "tb", lessonIds: ["other"] }, ADMIN))).status).toBe(400);
    mockPrisma.textbook.findUnique.mockResolvedValue({ ...TEXTBOOK, language: "englisch" });
    expect((await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { textbookId: "tb", lessonIds: ["l1"] }, ADMIN))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 503 without OPENAI_API_KEY", async () => {
    delete process.env.OPENAI_API_KEY;
    expect((await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { textbookId: "tb", lessonIds: ["l1"] }, ADMIN))).status).toBe(503);
  });

  it("generates, maps refs to vocab ids and checks, without saving", async () => {
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      const prompt = JSON.parse(String(init.body)).messages[0].content as string;
      const ref = (term: string) => prompt.split("\n").find((l) => l.includes(`| ${term} |`))!.split(" | ")[0];
      return Promise.resolve(
        reply({
          titel: "Probe",
          uebersetzung: "Der Sklave lobt.",
          saetze: [
            {
              woerter: [
                { form: "Servus", wort: ref("servus"), bestimmung: "nom.sg", rolle: "subjekt", teilsatz: 1, zeichen: "" },
                { form: "laudant", wort: ref("laudāre"), bestimmung: "3pl", rolle: "praedikat", teilsatz: 1, zeichen: "." },
              ],
            },
          ],
        }),
      );
    });
    const res = await GENERATE(jsonReq("/api/texts/manage/generate", "POST", { textbookId: "tb", lessonIds: ["l1"] }, ADMIN));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.content.sentences[0].words.map((x: { wordId: string }) => x.wordId)).toEqual(["v-servus", "v-laudare"]);
    expect(body.check.ok).toBe(false);
    expect(body.check.issues[0].message).toMatch(/Kongruenz/);
    expect(body.model).toBe("gpt-4.1-mini");
    expect(mockPrisma.latinText.create).not.toHaveBeenCalled();
  });
});

describe("POST/GET /api/texts/manage (ALE-105)", () => {
  const save = (body: Record<string, unknown>) => SAVE(jsonReq("/api/texts/manage", "POST", { textbookId: "tb", lessonIds: ["l1"], model: "m", ...body }, ADMIN));

  it("saves a draft even with errors, and releases only a text without errors", async () => {
    mockPrisma.latinText.create.mockResolvedValue({ id: "new" });
    expect((await save({ ...BAD, status: "draft" })).status).toBe(201);
    const conflict = await save({ ...BAD, status: "released" });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).check.ok).toBe(false);
    expect(mockPrisma.latinText.create).toHaveBeenCalledTimes(1);
    expect((await save({ ...GOOD, status: "released" })).status).toBe(201);
    expect(mockPrisma.latinText.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "released", lessonIds: ["l1"], title: "Probe" }) }));
  });

  it("rejects invalid bodies", async () => {
    expect((await save({ ...GOOD, status: "public" })).status).toBe(400);
    expect((await save({ ...GOOD, status: "draft", sentences: [] })).status).toBe(400);
    expect((await save({ ...GOOD, status: "draft", lessonIds: [] })).status).toBe(400);
  });

  it("lists all texts with a fresh check", async () => {
    mockPrisma.latinText.findMany.mockResolvedValue([row("t1", GOOD), row("t2", BAD, { status: "draft" })]);
    const { texts } = await (await LIST(makeReq("/api/texts/manage?textbookId=tb", ADMIN))).json();
    expect(texts.map((t: { id: string; status: string; check: { ok: boolean } }) => [t.id, t.status, t.check.ok])).toEqual([
      ["t1", "released", true],
      ["t2", "draft", false],
    ]);
    expect(mockPrisma.latinText.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { textbookId: "tb" } }));
  });
});

describe("PATCH/DELETE /api/texts/manage/[id] (ALE-105)", () => {
  const patch = (id: string, body: unknown) => PATCH(jsonReq(`/api/texts/manage/${id}`, "PATCH", body, ADMIN), params({ id }));

  it("re-checks on release and refuses texts with errors", async () => {
    mockPrisma.latinText.findUnique.mockResolvedValue(row("t1", BAD, { status: "draft" }));
    expect((await patch("t1", { status: "released" })).status).toBe(409);
    expect(mockPrisma.latinText.update).not.toHaveBeenCalled();
    mockPrisma.latinText.findUnique.mockResolvedValue(row("t1", GOOD, { status: "draft" }));
    expect((await patch("t1", { status: "released" })).status).toBe(200);
    expect(mockPrisma.latinText.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { status: "released" } });
  });

  it("can always go back to draft; 404 and 400", async () => {
    mockPrisma.latinText.findUnique.mockResolvedValue(row("t1", BAD));
    expect((await patch("t1", { status: "draft" })).status).toBe(200);
    expect((await patch("t1", { status: "gone" })).status).toBe(400);
    mockPrisma.latinText.findUnique.mockResolvedValue(null);
    expect((await patch("x", { status: "draft" })).status).toBe(404);
  });

  it("discards a text", async () => {
    mockPrisma.latinText.delete.mockResolvedValue({});
    expect((await DELETE(makeReq("/api/texts/manage/t1", { method: "DELETE" }), params({ id: "t1" }))).status).toBe(204);
    mockPrisma.latinText.delete.mockRejectedValue({ code: "P2025" });
    expect((await DELETE(makeReq("/api/texts/manage/x", { method: "DELETE" }), params({ id: "x" }))).status).toBe(404);
  });
});
