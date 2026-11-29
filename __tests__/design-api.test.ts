import { describe, it, expect } from "vitest";
import { jsonReq, makeReq } from "./helpers";
import { PUT } from "@/app/api/design/route";

const ONE_YEAR = 60 * 60 * 24 * 365;

describe("PUT /api/design (ALE-89)", () => {
  it("stores the design as a server cookie for a year (script cookies last only 7 days in Safari)", async () => {
    const res = await PUT(jsonReq("/api/design", "PUT", { design: "bunt" }));
    expect(res.status).toBe(204);
    const cookie = res.cookies.get("vt_design");
    expect(cookie).toMatchObject({ value: "bunt", path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
    // nicht httpOnly, sonst könnte der Rückfall per document.cookie die Wahl nicht mehr ändern
    expect(cookie?.httpOnly).toBeFalsy();
    expect(res.cookies.get("vt_sound")).toBeUndefined();
  });

  it("stores the sound choice", async () => {
    const off = await PUT(jsonReq("/api/design", "PUT", { sound: false }));
    expect(off.cookies.get("vt_sound")).toMatchObject({ value: "off", maxAge: ONE_YEAR });
    const on = await PUT(jsonReq("/api/design", "PUT", { sound: true }));
    expect(on.cookies.get("vt_sound")?.value).toBe("on");
  });

  it("marks the cookie secure behind the https login proxy", async () => {
    const req = makeReq("/api/design", { method: "PUT", body: JSON.stringify({ design: "klassisch" }), headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https" } });
    expect((await PUT(req)).cookies.get("vt_design")?.secure).toBe(true);
    expect((await PUT(jsonReq("/api/design", "PUT", { design: "klassisch" }))).cookies.get("vt_design")?.secure).toBeFalsy();
  });

  it.each([{}, { design: "neon" }, { sound: "off" }, { design: "bunt", sound: 1 }])("rejects invalid input %j", async (body) => {
    expect((await PUT(jsonReq("/api/design", "PUT", body))).status).toBe(400);
  });

  it("rejects invalid JSON", async () => {
    const res = await PUT(makeReq("/api/design", { method: "PUT", body: "{", headers: { "Content-Type": "application/json" } }));
    expect(res.status).toBe(400);
  });
});
