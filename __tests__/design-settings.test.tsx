import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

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

describe("DesignSettings", () => {
  beforeEach(() => {
    refresh.mockReset();
    clearCookies();
    document.documentElement.dataset.design = "klassisch";
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">';
  });

  it("switches to Bunt, stores the choice and updates page and status bar at once", () => {
    setup();
    expect(screen.getByRole("radio", { name: "Klassisch" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: /Ton/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Bunt" }));

    expect(screen.getByRole("radio", { name: "Bunt" })).toHaveAttribute("aria-checked", "true");
    expect(document.cookie).toContain("vt_design=bunt");
    expect(document.documentElement.dataset.design).toBe("bunt");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute("content", "#f5f3ff");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("switches back to Klassisch", () => {
    setup("bunt");
    fireEvent.click(screen.getByRole("radio", { name: "Klassisch" }));
    expect(document.cookie).toContain("vt_design=klassisch");
    expect(document.documentElement.dataset.design).toBe("klassisch");
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute("content", "#ffffff");
  });

  it("offers the sound switch only in Bunt and stores it", () => {
    setup("bunt");
    const toggle = screen.getByRole("button", { name: "Ton bei richtiger Antwort" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(document.cookie).toContain("vt_sound=off");
    fireEvent.click(toggle);
    expect(document.cookie).toContain("vt_sound=on");
  });

  it("shows the stored sound choice", () => {
    setup("bunt", false);
    expect(screen.getByRole("button", { name: "Ton bei richtiger Antwort" })).toHaveAttribute("aria-pressed", "false");
  });
});
