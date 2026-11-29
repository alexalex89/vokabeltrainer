import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeReq } from "./helpers";

const mockPrisma = vi.hoisted(() => ({ lesson: { findUnique: vi.fn() }, vocab: { createMany: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { POST } from "@/app/api/import/photo/route";

function form(fields: Record<string, string | Blob>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return makeReq("/api/import/photo", { method: "POST", body: fd });
}

const image = () => new File([new Uint8Array([1, 2, 3])], "seite.jpg", { type: "image/jpeg" });
const lesson = { id: "l1", textbook: { language: "latein", layoutHint: "Spalte 3 enthält Beispiele" } };

describe("POST /api/import/photo", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    process.env.OPENAI_API_KEY = "test-key";
    delete process.env.OPENAI_MODEL;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejects missing lessonId, missing image and non-images", async () => {
    expect((await POST(form({ image: image() }))).status).toBe(400);
    expect((await POST(form({ lessonId: "l1" }))).status).toBe(400);
    expect((await POST(form({ lessonId: "l1", image: new File(["x"], "a.txt", { type: "text/plain" }) }))).status).toBe(400);
  });

  it("rejects image formats the recognition does not support with a clear message", async () => {
    const res = await POST(form({ lessonId: "l1", image: new File([new Uint8Array([1])], "a.heic", { type: "image/heic" }) }));
    expect(res.status).toBe(400);
    expect((await res.json()).details).toMatch(/JPEG/);
  });

  it("rejects oversized uploads by Content-Length before reading the body", async () => {
    const req = makeReq("/api/import/photo", { method: "POST", body: "x", headers: { "Content-Length": String(20 * 1024 * 1024) } });
    expect((await POST(req)).status).toBe(413);
  });

  it("returns 404 for unknown lesson", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(null);
    expect((await POST(form({ lessonId: "x", image: image() }))).status).toBe(404);
  });

  it("returns 503 with a clear message when no API key is set", async () => {
    delete process.env.OPENAI_API_KEY;
    mockPrisma.lesson.findUnique.mockResolvedValue(lesson);
    const res = await POST(form({ lessonId: "l1", image: image() }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/OPENAI_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the textbook layout hint into the prompt and returns drafts without saving", async () => {
    mockPrisma.lesson.findUnique.mockResolvedValue(lesson);
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  vokabeln: [{ latein: "et", bedeutungen: ["und"], wortart: "sonstige", stammformen: null, genitiv: null, genus: null, beispiel: null }],
                }),
              },
            },
          ],
        }),
      ),
    );

    const res = await POST(form({ lessonId: "l1", image: image() }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.drafts).toEqual([expect.objectContaining({ term: "et" })]);
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.messages[0].content).toContain("Spalte 3 enthält Beispiele");
    expect(mockPrisma.vocab.createMany).not.toHaveBeenCalled();
  });
});
