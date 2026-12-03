import { afterEach, describe, it, expect, vi } from "vitest";
import { API_KEY_HEADER, canManage, decodeHeader, isAdminRole, remoteDisplayName, remoteUser, REMOTE_ROLE_HEADER } from "@/lib/auth";

describe("isAdminRole", () => {
  it.each(["Admin", "admin", " Admin ", "Vokabeln, Admin", "Admin,Vokabeln"])("grants management for %j", (role) => {
    expect(isAdminRole(role)).toBe(true);
  });

  it.each([null, "", " ", "Vokabeln", "Administrator", "Admins", "Vokabeln, Gast", ", ,"])("denies management for %j", (role) => {
    expect(isAdminRole(role)).toBe(false);
  });
});

describe("canManage", () => {
  it("reads the Remote-Role header set by the login proxy", () => {
    expect(REMOTE_ROLE_HEADER).toBe("remote-role");
    expect(canManage(new Headers({ "Remote-Role": "Admin" }))).toBe(true);
    expect(canManage(new Headers({ "Remote-Role": "Vokabeln" }))).toBe(false);
    expect(canManage(new Headers())).toBe(false);
  });
});

describe("canManage with ADMIN_API_KEY", () => {
  const KEY = "k".repeat(40);
  afterEach(() => vi.unstubAllEnvs());

  it("grants management for the configured key in X-Api-Key", () => {
    vi.stubEnv("ADMIN_API_KEY", KEY);
    expect(API_KEY_HEADER).toBe("x-api-key");
    expect(canManage(new Headers({ "X-Api-Key": KEY }))).toBe(true);
  });

  it.each([
    ["a wrong key", KEY, "x".repeat(40)],
    ["a key prefix", KEY, KEY.slice(0, 39)],
    ["a longer key", KEY, `${KEY}x`],
    ["an empty header", KEY, ""],
    ["no configured key", "", ""],
    ["a header without configured key", "", KEY],
  ])("denies management for %s", (_case, configured, sent) => {
    vi.stubEnv("ADMIN_API_KEY", configured);
    expect(canManage(new Headers({ "X-Api-Key": sent }))).toBe(false);
  });

  it("denies management without the header", () => {
    vi.stubEnv("ADMIN_API_KEY", KEY);
    expect(canManage(new Headers())).toBe(false);
  });
});

describe("remoteUser / remoteDisplayName (ALE-91)", () => {
  /** Wie Node einen UTF-8-Header liefert: jedes Byte als latin1-Zeichen. */
  const asNodeHeader = (value: string) => Buffer.from(value, "utf8").toString("latin1");

  it("reads and trims the Pangolin user, null without one", () => {
    expect(remoteUser(new Headers({ "Remote-User": " user-a " }))).toBe("user-a");
    expect(remoteUser(new Headers())).toBeNull();
    expect(remoteUser(new Headers({ "Remote-User": "  " }))).toBeNull();
    expect(remoteUser(new Headers({ "Remote-User": "x".repeat(201) }))).toBeNull();
  });

  it("decodes UTF-8 sent as latin1 bytes and leaves real latin1 alone", () => {
    expect(decodeHeader(asNodeHeader("Bär Größe"))).toBe("Bär Größe");
    expect(decodeHeader("plain")).toBe("plain");
    expect(decodeHeader("Grüß")).toBe("Grüß"); // kein gültiges UTF-8 → unverändert
    expect(remoteDisplayName(new Headers({ "Remote-Name": asNodeHeader("Ölbaum") }), "user-a")).toBe("Ölbaum");
  });

  it("falls back to the user name without Remote-Name", () => {
    expect(remoteDisplayName(new Headers(), "user-a")).toBe("user-a");
    expect(remoteDisplayName(new Headers({ "Remote-Name": " " }), "user-a")).toBe("user-a");
  });
});
