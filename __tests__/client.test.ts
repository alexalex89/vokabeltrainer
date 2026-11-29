import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api, ReloadableError } from "@/lib/client";

async function failure(p: Promise<unknown>): Promise<Error & { kind?: string }> {
  try {
    await p;
  } catch (e) {
    return e as Error & { kind?: string };
  }
  throw new Error("expected api() to fail");
}

describe("api()", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("does not follow redirects and keeps the caller's init", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    const body = new FormData();
    await expect(api("/api/x", { method: "POST", body })).resolves.toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledWith("/api/x", expect.objectContaining({ redirect: "manual", method: "POST", body }));
  });

  it("reports an expired login when the proxy redirects (opaque redirect)", async () => {
    fetchMock.mockResolvedValue({ type: "opaqueredirect", ok: false, status: 0 });
    const err = await failure(api("/api/x"));
    expect(err).toBeInstanceOf(ReloadableError);
    expect(err.kind).toBe("session");
    expect(err.message).toBe("Deine Anmeldung ist abgelaufen.");
  });

  it.each([401, 403])("treats a %i from the proxy as an expired login", async (status) => {
    fetchMock.mockResolvedValue(new Response("<html>Login</html>", { status }));
    const err = await failure(api("/api/x"));
    expect(err).toBeInstanceOf(ReloadableError);
    expect(err.kind).toBe("session");
  });

  it("reports missing rights from the app itself without offering a new login (ALE-90)", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "Forbidden", details: "Die Verwaltung ist nur für Admins." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const err = await failure(api("/api/textbooks"));
    expect(err).not.toBeInstanceOf(ReloadableError);
    expect(err.message).toBe("Die Verwaltung ist nur für Admins.");
  });

  it("still treats a JSON 403 that is not ours as an expired login", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "Unauthorized" }), { status: 403 }));
    const err = await failure(api("/api/x"));
    expect(err).toBeInstanceOf(ReloadableError);
    expect(err.kind).toBe("session");
  });

  it("reports a missing connection when fetch itself fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const err = await failure(api("/api/x"));
    expect(err).toBeInstanceOf(ReloadableError);
    expect(err.kind).toBe("offline");
    expect(err.message).toBe("Keine Verbindung zum Server. Bitte prüfe die Internetverbindung.");
  });

  it("keeps the readable server error and the 204 handling", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: "Nicht gefunden" }), { status: 404 }));
    const err = await failure(api("/api/x"));
    expect(err).not.toBeInstanceOf(ReloadableError);
    expect(err.message).toBe("Nicht gefunden");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api("/api/x", { method: "DELETE" })).resolves.toBeUndefined();
  });
});
