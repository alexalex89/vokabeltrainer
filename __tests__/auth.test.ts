import { describe, it, expect } from "vitest";
import { canManage, decodeHeader, isAdminRole, remoteDisplayName, remoteUser, REMOTE_ROLE_HEADER } from "@/lib/auth";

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
