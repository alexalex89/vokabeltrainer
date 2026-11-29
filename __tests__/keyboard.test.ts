import { describe, it, expect, vi, afterEach } from "vitest";
import { keyboardInset, revealAboveKeyboard, onKeyboardGrow, REVEAL_MARGIN } from "@/lib/keyboard";

class FakeViewport extends EventTarget {
  constructor(
    public height: number,
    public offsetTop = 0,
  ) {
    super();
  }
  resize(height: number) {
    this.height = height;
    this.dispatchEvent(new Event("resize"));
  }
}

function fakeWindow(innerHeight: number, vv?: FakeViewport) {
  return { innerHeight, visualViewport: vv ?? null, scrollBy: vi.fn() } as unknown as Window & { scrollBy: ReturnType<typeof vi.fn> };
}

function block(top: number, height: number) {
  return {
    getBoundingClientRect: () => ({ top, bottom: top + height, height }),
    scrollIntoView: vi.fn(),
  } as unknown as HTMLElement & { scrollIntoView: ReturnType<typeof vi.fn> };
}

describe("keyboardInset", () => {
  it("is the part of the window covered by the on-screen keyboard", () => {
    expect(keyboardInset(fakeWindow(800, new FakeViewport(450)))).toBe(350);
    expect(keyboardInset(fakeWindow(800, new FakeViewport(450, 100)))).toBe(250);
  });

  it("is 0 without keyboard or without visualViewport", () => {
    expect(keyboardInset(fakeWindow(800, new FakeViewport(800)))).toBe(0);
    expect(keyboardInset(fakeWindow(800))).toBe(0);
  });
});

describe("revealAboveKeyboard", () => {
  it("scrolls a block hidden by the keyboard up above it (iOS: only the visual viewport shrinks)", () => {
    const win = fakeWindow(800, new FakeViewport(400));
    revealAboveKeyboard(block(500, 60), win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 560 + REVEAL_MARGIN - 400 });
  });

  it("does nothing when the block is visible", () => {
    const win = fakeWindow(800, new FakeViewport(400));
    revealAboveKeyboard(block(200, 60), win);
    expect(win.scrollBy).not.toHaveBeenCalled();
  });

  it("scrolls up when the block lies above the visible area", () => {
    const win = fakeWindow(800, new FakeViewport(400, 300));
    revealAboveKeyboard(block(100, 60), win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 100 - REVEAL_MARGIN - 300 });
  });

  it("aligns a block taller than the visible area to its bottom, so Weiter stays visible", () => {
    const win = fakeWindow(800, new FakeViewport(400));
    revealAboveKeyboard(block(100, 500), win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 600 + REVEAL_MARGIN - 400 });
  });

  it("takes an already panned visual viewport into account", () => {
    const win = fakeWindow(800, new FakeViewport(400, 200));
    revealAboveKeyboard(block(500, 60), win);
    expect(win.scrollBy).not.toHaveBeenCalled();
    revealAboveKeyboard(block(600, 60), win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 660 + REVEAL_MARGIN - 600 });
  });

  it("without keyboard behaves like before: scrolls a block below the window into view", () => {
    const win = fakeWindow(800, new FakeViewport(800));
    revealAboveKeyboard(block(900, 60), win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 960 + REVEAL_MARGIN - 800 });
  });

  it("falls back to scrollIntoView without visualViewport", () => {
    const win = fakeWindow(800);
    const el = block(900, 60);
    revealAboveKeyboard(el, win);
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(win.scrollBy).not.toHaveBeenCalled();
  });
});

describe("onKeyboardGrow", () => {
  afterEach(() => vi.useRealTimers());

  it("calls back when the visible area shrinks shortly after, not when it grows or later", () => {
    vi.useFakeTimers();
    const vv = new FakeViewport(500);
    const cb = vi.fn();
    onKeyboardGrow(cb, fakeWindow(800, vv), 1000);

    vv.resize(450);
    expect(cb).toHaveBeenCalledTimes(1);
    vv.resize(600);
    expect(cb).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    vv.resize(300);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("stops listening when cleaned up", () => {
    const vv = new FakeViewport(500);
    const cb = vi.fn();
    const stop = onKeyboardGrow(cb, fakeWindow(800, vv), 1000);
    stop();
    vv.resize(300);
    expect(cb).not.toHaveBeenCalled();
  });

  it("is a no-op without visualViewport", () => {
    expect(() => onKeyboardGrow(vi.fn(), fakeWindow(800), 1000)()).not.toThrow();
  });
});
