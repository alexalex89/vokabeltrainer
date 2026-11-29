import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import vm from "vm";

type Listener = (event: unknown) => void;

function loadServiceWorker(fetchImpl: (req: unknown) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const self = {
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(() => Promise.resolve()) },
  };
  // bewusst ohne `caches`: der Service Worker darf nichts cachen
  const context = vm.createContext({ self, fetch: fetchImpl, Response, Promise });
  vm.runInContext(readFileSync(path.join(__dirname, "..", "public", "sw.js"), "utf8"), context);
  return { listeners, self };
}

function fetchEvent(request: { url: string; method?: string; mode?: string }) {
  const event = {
    request: { method: "GET", mode: "cors", ...request },
    respondWith: vi.fn(),
  };
  return event;
}

describe("service worker", () => {
  it("activates immediately", () => {
    const { listeners, self } = loadServiceWorker(() => Promise.reject(new Error("unused")));
    listeners.install({ waitUntil: vi.fn() });
    expect(self.skipWaiting).toHaveBeenCalled();
    const waitUntil = vi.fn();
    listeners.activate({ waitUntil });
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it("does not intercept API calls, assets or non-GET requests", () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response("x")));
    const { listeners } = loadServiceWorker(fetchImpl);
    for (const req of [
      { url: "https://app.example/api/practice?language=latein" },
      { url: "https://app.example/_next/static/chunk.js" },
      { url: "https://app.example/api/practice/answer", method: "POST" },
      { url: "https://app.example/lernen", method: "POST", mode: "navigate" },
    ]) {
      const event = fetchEvent(req);
      listeners.fetch(event);
      expect(event.respondWith).not.toHaveBeenCalled();
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("passes navigations through to the network", async () => {
    const page = new Response("<p>Seite</p>", { status: 200 });
    const { listeners } = loadServiceWorker(() => Promise.resolve(page));
    const event = fetchEvent({ url: "https://app.example/lernen", mode: "navigate" });
    listeners.fetch(event);
    expect(event.respondWith).toHaveBeenCalledTimes(1);
    await expect(event.respondWith.mock.calls[0][0]).resolves.toBe(page);
  });

  it("shows a readable offline page instead of the browser error when the network fails", async () => {
    const { listeners } = loadServiceWorker(() => Promise.reject(new TypeError("Failed to fetch")));
    const event = fetchEvent({ url: "https://app.example/", mode: "navigate" });
    listeners.fetch(event);
    const res: Response = await event.respondWith.mock.calls[0][0];
    expect(res.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const html = await res.text();
    expect(html).toContain("Keine Verbindung");
    expect(html).toContain("Erneut versuchen");
  });
});
