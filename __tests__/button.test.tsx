import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";

describe("Button in design Bunt (ALE-89)", () => {
  it("makes the default size larger only via min-height, so explicit 44 px tap targets stay", () => {
    render(<Button className="h-11 md:h-9">Los</Button>);
    const classes = screen.getByRole("button").className.split(/\s+/);
    expect(classes).toContain("bunt:min-h-10");
    expect(classes).toContain("h-11");
    expect(classes.filter((c) => /^bunt:h-/.test(c))).toEqual([]);
  });

  it.each(["xs", "sm", "icon", "icon-sm"] as const)("leaves size %s without the larger Bunt size", (size) => {
    render(<Button size={size}>x</Button>);
    expect(screen.getByRole("button").className).not.toMatch(/bunt:(min-h|h|text)-/);
  });
});
