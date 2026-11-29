import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ErrorMessage } from "@/components/error-message";
import { ReloadableError } from "@/lib/client";

describe("ErrorMessage", () => {
  const reload = vi.fn();
  afterEach(() => {
    reload.mockReset();
    vi.unstubAllGlobals();
  });

  it("shows a plain error without a button", () => {
    render(<ErrorMessage error={new Error("Nicht gefunden")} />);
    expect(screen.getByText("Nicht gefunden")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers a new login for an expired session (no reload button in the installed app)", () => {
    vi.stubGlobal("location", { ...window.location, reload });
    render(<ErrorMessage error={new ReloadableError("session", "Deine Anmeldung ist abgelaufen.")} />);
    expect(screen.getByText("Deine Anmeldung ist abgelaufen.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Neu anmelden" }));
    expect(reload).toHaveBeenCalled();
  });

  it("offers to reload when the connection is missing", () => {
    vi.stubGlobal("location", { ...window.location, reload });
    render(<ErrorMessage error={new ReloadableError("offline", "Keine Verbindung")} />);
    fireEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
    expect(reload).toHaveBeenCalled();
  });
});
