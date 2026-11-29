import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { render, screen } from "@testing-library/react";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));
const role = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(role.current === null ? {} : { "Remote-Role": role.current }),
}));

import RootLayout, { metadata, viewport } from "@/app/layout";
import { NavLinks } from "@/components/nav-links";
import StartPage from "@/app/page";

describe("RootLayout", () => {
  it("links the manifest with credentials so it loads behind the login proxy", async () => {
    const html = renderToStaticMarkup(await RootLayout({ children: <p>Inhalt</p> }));
    const doc = new DOMParser().parseFromString(html, "text/html");
    const links = doc.querySelectorAll('link[rel="manifest"]');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("/manifest.webmanifest");
    expect(links[0].getAttribute("crossorigin")).toBe("use-credentials");
    expect(doc.body.textContent).toContain("Inhalt");
  });

  it.each([
    [null, false],
    ["Vokabeln", false],
    ["Admin", true],
  ])("offers the admin area in the navigation only to admins (role %j)", async (r, offered) => {
    role.current = r;
    pathname.current = "/";
    const html = renderToStaticMarkup(await RootLayout({ children: <p>Inhalt</p> }));
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector('nav a[href="/admin"]') !== null).toBe(offered);
    expect(doc.querySelector('nav a[href="/statistik"]')).not.toBeNull();
  });

  it("sets theme colour, apple web app and icons", () => {
    expect(viewport).toMatchObject({ themeColor: "#ffffff", viewportFit: "cover", interactiveWidget: "resizes-content" });
    expect(metadata.appleWebApp).toMatchObject({ capable: true, statusBarStyle: "default" });
    expect(metadata.icons).toMatchObject({ icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" });
    // kein zweiter, automatisch erzeugter Manifest-Link ohne Credentials
    expect(metadata.manifest).toBeUndefined();
  });
});

describe("NavLinks", () => {
  it("shows four entries with a short label for the admin area", () => {
    pathname.current = "/";
    render(<NavLinks canManage />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", "/", "/statistik", "/admin"]);
    expect(screen.getByRole("link", { name: "Vokabeln verwalten" })).toHaveTextContent("Verwalten");
  });

  it("hides the admin area without management rights (ALE-90)", () => {
    pathname.current = "/";
    render(<NavLinks />);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/", "/", "/statistik"]);
    expect(screen.queryByRole("link", { name: "Vokabeln verwalten" })).not.toBeInTheDocument();
  });

  it("marks the current section", () => {
    pathname.current = "/statistik";
    render(<NavLinks />);
    expect(screen.getByRole("link", { name: "Statistik" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Lernen" })).not.toHaveAttribute("aria-current");
  });

  it("marks Lernen during a practice session and Verwalten in lesson admin", () => {
    pathname.current = "/lernen";
    const { unmount } = render(<NavLinks />);
    expect(screen.getByRole("link", { name: "Lernen" })).toHaveAttribute("aria-current", "page");
    unmount();
    pathname.current = "/admin/lektion/l1";
    render(<NavLinks canManage />);
    expect(screen.getByRole("link", { name: "Vokabeln verwalten" })).toHaveAttribute("aria-current", "page");
  });
});

describe("Start page (ALE-90)", () => {
  it.each([
    [null, false],
    ["Vokabeln", false],
    ["Admin", true],
  ])("passes the management right for role %j to Home", async (r, expected) => {
    role.current = r;
    const el = await StartPage();
    expect(el.props.canManage).toBe(expected);
  });
});
