import { describe, it, expect } from "vitest";
import { canManage, isAdminRole, REMOTE_ROLE_HEADER } from "@/lib/auth";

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
