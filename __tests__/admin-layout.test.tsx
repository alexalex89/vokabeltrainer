import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const role = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(role.current === null ? {} : { "Remote-Role": role.current }),
}));

import AdminLayout from "@/app/admin/layout";

async function renderLayout() {
  render(await AdminLayout({ children: <p>Verwaltung</p> }));
}

describe("AdminLayout (ALE-90)", () => {
  it.each([null, "Vokabeln"])("shows a notice instead of the admin area for role %j", async (r) => {
    role.current = r;
    await renderLayout();
    expect(screen.getByRole("heading", { name: "Keine Berechtigung" })).toBeInTheDocument();
    expect(screen.getByText(/nur für Admins/)).toBeInTheDocument();
    const back = screen.getByRole("link", { name: "Zum Lernen" });
    expect(back).toHaveAttribute("href", "/");
    expect(back.className).toContain("min-h-11");
    expect(screen.queryByText("Verwaltung")).not.toBeInTheDocument();
  });

  it("renders the admin area for admins", async () => {
    role.current = "Admin";
    await renderLayout();
    expect(screen.getByText("Verwaltung")).toBeInTheDocument();
    expect(screen.queryByText("Keine Berechtigung")).not.toBeInTheDocument();
  });
});
