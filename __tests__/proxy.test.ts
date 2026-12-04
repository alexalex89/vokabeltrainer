import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { proxy, config, LEARNING_API_PATHS } from "@/proxy";
import { makeReq } from "./helpers";

/** Alle API-Pfade als Muster mit Platzhalter, z. B. "/api/lessons/x/csv". */
function apiRoutePaths(): string[] {
  const root = path.resolve(__dirname, "../app/api");
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const segment = entry.name.startsWith("[") ? "x" : entry.name;
        walk(path.join(dir, entry.name), `${prefix}/${segment}`);
      } else if (entry.name === "route.ts") {
        out.push(prefix);
      }
    }
  };
  walk(root, "/api");
  return out.sort();
}

/** API-Pfade, die Lernen, Statistik und Startseite aufrufen (ohne Query), aus dem Quelltext gelesen. */
function learnerApiCalls(): string[] {
  const dirs = ["components/home", "components/practice", "components/stats", "components/design", "components/study", "components/grammar", "components/texts/translate", "app/lernen", "app/statistik", "app/einpraegen", "app/grammatik", "app/texte"];
  const files = [path.resolve(__dirname, "../app/page.tsx"), path.resolve(__dirname, "../components/learner-languages.ts")];
  for (const d of dirs) {
    const abs = path.resolve(__dirname, "..", d);
    for (const f of readdirSync(abs, { recursive: true, encoding: "utf8" })) if (/\.tsx?$/.test(f)) files.push(path.join(abs, f));
  }
  const calls = new Set<string>();
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/["'`](\/api\/[^"'`?$]*)/g)) calls.add(m[1]);
  }
  return [...calls].sort();
}

const METHODS = ["GET", "POST", "PUT", "DELETE"];

function call(url: string, method: string, role?: string) {
  return proxy(makeReq(url, { method, headers: role === undefined ? {} : { "Remote-Role": role } }));
}

function passed(res: Response) {
  return res.headers.get("x-middleware-next") === "1";
}

describe("proxy (ALE-90)", () => {
  const routes = apiRoutePaths();
  const adminRoutes = routes.filter((r) => !LEARNING_API_PATHS.includes(r));

  it("only runs for the API", () => {
    expect(config.matcher).toBe("/api/:path*");
  });

  it("allowlists only existing routes, and the learning pages need nothing else", () => {
    for (const p of LEARNING_API_PATHS) expect(routes).toContain(p);
    expect([...LEARNING_API_PATHS].sort()).toEqual(["/api/design", "/api/grammar/answer", "/api/grammar/due", "/api/grammar/lemma/answer", "/api/grammar/lesson", "/api/grammar/lookup", "/api/grammar/sentences", "/api/grammar/sentences/answer", "/api/grammar/sort/answer", "/api/grammar/tasks", "/api/grammar/topics", "/api/health", "/api/me", "/api/overview", "/api/practice", "/api/practice/answer", "/api/stats", "/api/study", "/api/texts"]);
    expect(adminRoutes.length).toBeGreaterThan(0);
  });

  it("covers every API call of the learning and statistics pages", () => {
    const calls = learnerApiCalls();
    expect(calls).toEqual(["/api/design", "/api/grammar/answer", "/api/grammar/due", "/api/grammar/lemma/answer", "/api/grammar/lesson", "/api/grammar/lookup", "/api/grammar/sentences", "/api/grammar/sentences/answer", "/api/grammar/sort/answer", "/api/grammar/tasks", "/api/grammar/topics", "/api/me", "/api/overview", "/api/practice", "/api/practice/answer", "/api/stats", "/api/study", "/api/texts"]);
    for (const c of calls) expect(LEARNING_API_PATHS).toContain(c);
  });

  it("ALE-91: user management and lesson releases are admin routes; a Pangolin user alone is not enough", () => {
    for (const r of ["/api/users", "/api/users/progress", "/api/users/x", "/api/users/x/progress", "/api/users/x/stats", "/api/users/x/legacy", "/api/lessons/x/releases/x", "/api/classes", "/api/classes/x", "/api/lessons/x/class-releases/x", "/api/lessons/x/grammar", "/api/lessons/x/skills", "/api/lessons/x/skills/x", "/api/vocabs/x/lexeme", "/api/texts/manage", "/api/texts/manage/generate", "/api/texts/manage/x"]) {
      expect(adminRoutes).toContain(r);
      expect(proxy(makeReq(r, { headers: { "Remote-User": "user-a", "Remote-Role": "Vokabeln" } })).status).toBe(403);
      expect(passed(proxy(makeReq(r, { headers: { "Remote-User": "user-a", "Remote-Role": "Admin" } })))).toBe(true);
    }
  });

  it.each([undefined, "", "Vokabeln", "Administrator"])("blocks every admin route for role %j with a readable 403", async (role) => {
    for (const route of adminRoutes) {
      for (const method of METHODS) {
        const res = call(route, method, role);
        expect(res.status, `${method} ${route}`).toBe(403);
        const body = await res.json();
        expect(body.error).toBe("Forbidden");
        expect(body.details).toMatch(/Verwaltung/);
      }
    }
  });

  it("lets learners use the learning API", () => {
    for (const route of LEARNING_API_PATHS) {
      expect(passed(call(route, "GET")), route).toBe(true);
      expect(passed(call(route, "GET", "Vokabeln")), route).toBe(true);
    }
    expect(passed(call("/api/practice/answer", "POST", "Vokabeln"))).toBe(true);
    expect(passed(call("/api/grammar/answer", "POST", "Vokabeln"))).toBe(true);
    // Design wählen dürfen alle (ALE-89), es gibt keine Rechte
    expect(passed(call("/api/design", "PUT", "Vokabeln"))).toBe(true);
    expect(passed(call("/api/design", "PUT"))).toBe(true);
  });

  it("lets admins use everything", () => {
    for (const route of routes) {
      for (const method of METHODS) expect(passed(call(route, method, "Admin")), `${method} ${route}`).toBe(true);
    }
    expect(passed(call("/api/textbooks", "POST", "Vokabeln, Admin"))).toBe(true);
  });

  it("lets automation with ADMIN_API_KEY use everything, but not with a wrong key", () => {
    const key = "k".repeat(40);
    vi.stubEnv("ADMIN_API_KEY", key);
    try {
      for (const route of routes) {
        for (const method of METHODS) {
          expect(passed(proxy(makeReq(route, { method, headers: { "X-Api-Key": key } }))), `${method} ${route}`).toBe(true);
        }
      }
      for (const route of adminRoutes) expect(proxy(makeReq(route, { headers: { "X-Api-Key": "wrong" } })).status, route).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("ALE-105: the learning text route only reads; writing texts is admin-only", async () => {
    const mod = await import("@/app/api/texts/route");
    expect(Object.keys(mod).filter((k) => /^[A-Z]+$/.test(k))).toEqual(["GET"]);
    expect(passed(call("/api/texts", "GET", "Vokabeln"))).toBe(true);
    for (const method of METHODS) {
      for (const route of ["/api/texts/manage", "/api/texts/manage/generate", "/api/texts/manage/x"]) expect(call(route, method, "Vokabeln").status, `${method} ${route}`).toBe(403);
    }
  });

  it("matches the allowlist exactly", () => {
    for (const url of ["/api/practice/", "/api/stats/x", "/api/overview/../textbooks", "/api/unknown"]) {
      expect(call(url, "GET").status, url).toBe(403);
    }
    // Query-Parameter ändern nichts am Pfad
    expect(passed(call("/api/practice?language=latein&mode=leitner", "GET"))).toBe(true);
  });
});
