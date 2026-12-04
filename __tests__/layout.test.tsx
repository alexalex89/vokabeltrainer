import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { render, screen } from "@testing-library/react";

const pathname = vi.hoisted(() => ({ current: "/" }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current, useRouter: () => ({ refresh }) }));
const role = vi.hoisted(() => ({ current: null as string | null }));
const cookieJar = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(role.current === null ? {} : { "Remote-Role": role.current }),
  cookies: async () => ({
    get: (name: string) => (name in cookieJar.current ? { name, value: cookieJar.current[name] } : undefined),
  }),
}));

import RootLayout, { generateViewport, metadata } from "@/app/layout";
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

  it("sets theme colour, apple web app and icons", async () => {
    cookieJar.current = {};
    expect(await generateViewport()).toMatchObject({ themeColor: "#ffffff", viewportFit: "cover", interactiveWidget: "resizes-content" });
    expect(metadata.appleWebApp).toMatchObject({ capable: true, statusBarStyle: "default" });
    expect(metadata.icons).toMatchObject({ icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" });
    // kein zweiter, automatisch erzeugter Manifest-Link ohne Credentials
    expect(metadata.manifest).toBeUndefined();
  });
});

describe("RootLayout design (ALE-89)", () => {
  const renderDoc = async () =>
    new DOMParser().parseFromString(renderToStaticMarkup(await RootLayout({ children: <p>Inhalt</p> })), "text/html");

  it.each([
    [{}, "klassisch"],
    [{ vt_design: "neon" }, "klassisch"],
    [{ vt_design: "klassisch" }, "klassisch"],
    [{ vt_design: "bunt" }, "bunt"],
  ])("renders the design from the cookie on the server, so nothing flashes (%j)", async (jar, design) => {
    cookieJar.current = jar;
    const doc = await renderDoc();
    expect(doc.documentElement.getAttribute("data-design")).toBe(design);
  });

  it.each([
    [{}, "#ffffff"],
    [{ vt_design: "bunt" }, "#f5f3ff"],
  ])("matches the status bar colour to the design (%j)", async (jar, colour) => {
    cookieJar.current = jar;
    expect((await generateViewport()).themeColor).toBe(colour);
  });
});

describe("NavLinks", () => {
  it("shows five entries with a short label for the admin area; the name only from sm on (ALE-105)", () => {
    pathname.current = "/";
    render(<NavLinks canManage />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", "/", "/statistik", "/admin", "/texte"]);
    expect(links[0].className).toContain("hidden sm:inline-flex");
    for (const l of links) expect(l.className).toContain("min-h-11");
    expect(screen.getByRole("link", { name: "Vokabeln verwalten" })).toHaveTextContent("Verwalten");
  });

  it("hides the admin area without management rights (ALE-90)", () => {
    pathname.current = "/";
    render(<NavLinks />);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/", "/", "/statistik"]);
    expect(screen.queryByRole("link", { name: "Vokabeln verwalten" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Texte" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")[0].className).not.toContain("hidden");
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
    pathname.current = "/einpraegen"; // ALE-96: Einprägen gehört zum Lernen
    const second = render(<NavLinks />);
    expect(screen.getByRole("link", { name: "Lernen" })).toHaveAttribute("aria-current", "page");
    second.unmount();
    pathname.current = "/admin/lektion/l1";
    const third = render(<NavLinks canManage />);
    expect(screen.getByRole("link", { name: "Vokabeln verwalten" })).toHaveAttribute("aria-current", "page");
    third.unmount();
    pathname.current = "/texte";
    render(<NavLinks canManage />);
    expect(screen.getByRole("link", { name: "Texte" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Lernen" })).not.toHaveAttribute("aria-current");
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
