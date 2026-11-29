import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { DesignProvider } from "@/components/design/design-provider";
import { DesignSettings } from "@/components/design/design-settings";
import type { Design } from "@/lib/design";

function clearCookies() {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0].trim();
    if (name) document.cookie = `${name}=; path=/; max-age=0`;
  }
}

function setup(initialDesign: Design = "klassisch", initialSound = true) {
  return render(
    <DesignProvider initialDesign={initialDesign} initialSound={initialSound}>
      <DesignSettings />
    </DesignProvider>,
  );
}

const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)]);

describe("DesignSettings", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    refresh.mockReset();
    clearCookies();
    document.documentElement.dataset.design = "klassisch";
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">';
  });

  it("switches to Bunt, stores the choice on the server and updates page and status bar at once", async () => {
    setup();
    expect(screen.getByRole("radio", { name: "Klassisch" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: /Ton/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Bunt" }));

    expect(screen.getByRole("radio", { name: "Bunt" })).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.design).toBe("bunt");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute("content", "#f5f3ff");
    // gespeichert per Set-Cookie vom Server (Safari kürzt Skript-Cookies auf 7 Tage), danach Server-Stand nachziehen
    expect(sent()).toEqual([["/api/design", "PUT", { design: "bunt" }]]);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(document.cookie).not.toContain("vt_design");
  });

  it("switches back to Klassisch", () => {
    setup("bunt");
    fireEvent.click(screen.getByRole("radio", { name: "Klassisch" }));
    expect(sent()).toEqual([["/api/design", "PUT", { design: "klassisch" }]]);
    expect(document.documentElement.dataset.design).toBe("klassisch");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute("content", "#ffffff");
  });

  it("offers the sound switch only in Bunt and stores it", () => {
    setup("bunt");
    const toggle = screen.getByRole("button", { name: "Ton bei richtiger Antwort" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(sent()).toEqual([
      ["/api/design", "PUT", { sound: false }],
      ["/api/design", "PUT", { sound: true }],
    ]);
  });

  it("keeps the choice as a script cookie when the server cannot store it", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    setup();
    fireEvent.click(screen.getByRole("radio", { name: "Bunt" }));
    await waitFor(() => expect(document.cookie).toContain("vt_design=bunt"));
    expect(document.documentElement.dataset.design).toBe("bunt");
  });

  it("shows the stored sound choice", () => {
    setup("bunt", false);
    expect(screen.getByRole("button", { name: "Ton bei richtiger Antwort" })).toHaveAttribute("aria-pressed", "false");
  });
});
