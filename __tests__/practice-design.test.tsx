import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const calls = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/sound", () => ({
  unlockSound: vi.fn(() => calls.push("unlock")),
  playSuccessSound: vi.fn(() => calls.push("play")),
}));

import { PracticeSession } from "@/components/practice/practice-session";
import { DesignProvider } from "@/components/design/design-provider";
import { PRAISES, type Design } from "@/lib/design";
import { playSuccessSound, unlockSound } from "@/lib/sound";

const card = { id: "v2", prompt: "et", wordType: "other", lessonName: "L1", fields: ["meaning"] };
const correct = { correct: true, box: 2, fields: [{ name: "meaning", correct: true, typo: false, expected: "und", given: "und" }], solution: { example: null } };
const wrong = { correct: false, box: 1, fields: [{ name: "meaning", correct: false, typo: false, expected: "und", given: "oder" }], solution: { example: null } };

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? reduce : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("PracticeSession in the designs (ALE-89)", () => {
  const fetchMock = vi.fn();

  function answerWith(result: unknown) {
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/api/practice?")) return Promise.resolve(json({ cards: [card] }));
      calls.push("fetch");
      return Promise.resolve(json(result));
    });
  }

  function ui(design: Design, sound = true) {
    return (
      <DesignProvider initialDesign={design} initialSound={sound}>
        <PracticeSession language="latein" mode="leitner" />
      </DesignProvider>
    );
  }

  async function answer(design: Design, result: unknown, sound = true) {
    answerWith(result);
    const view = render(ui(design, sound));
    await screen.findByTestId("prompt");
    fireEvent.change(screen.getByLabelText("Bedeutung (Deutsch)"), { target: { value: "und" } });
    fireEvent.click(screen.getByText("Prüfen"));
    await screen.findByText("Weiter");
    return view;
  }

  beforeEach(() => {
    fetchMock.mockReset();
    calls.length = 0;
    vi.mocked(unlockSound).mockClear();
    vi.mocked(playSuccessSound).mockClear();
    vi.stubGlobal("fetch", fetchMock);
    stubReducedMotion(false);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("praises a correct answer in Bunt, animates it and plays the sound after unlocking it within the tap", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { container } = await answer("bunt", correct);
    expect(screen.getByTestId("praise")).toHaveTextContent(PRAISES[0]);
    expect(screen.queryByText("Richtig!")).not.toBeInTheDocument();
    expect(screen.getByTestId("praise-check")).toHaveClass("animate-pop");
    expect(container.querySelector('[data-slot="card"]')).toHaveClass("animate-glow");
    // iOS gibt Audio nur innerhalb der Nutzergeste frei: vor dem Abruf freigeben, danach spielen
    expect(calls).toEqual(["unlock", "fetch", "play"]);
  });

  it("keeps the same praise when the result renders again", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const { rerender } = await answer("bunt", correct);
    random.mockReturnValue(0.9999);
    rerender(ui("bunt"));
    expect(screen.getByTestId("praise")).toHaveTextContent(PRAISES[0]);
  });

  it("shakes the wrong field in Bunt without a sound", async () => {
    await answer("bunt", wrong);
    expect(screen.getByLabelText("Bedeutung (Deutsch)")).toHaveClass("animate-shake");
    expect(screen.getByText("Leider falsch.")).toBeInTheDocument();
    expect(playSuccessSound).not.toHaveBeenCalled();
  });

  it("drops all animations with reduced motion", async () => {
    stubReducedMotion(true);
    const { container } = await answer("bunt", correct);
    expect(screen.getByTestId("praise")).toBeInTheDocument();
    expect(container.querySelector('[class*="animate-"]')).toBeNull();
  });

  it("drops the shake with reduced motion", async () => {
    stubReducedMotion(true);
    const { container } = await answer("bunt", wrong);
    expect(container.querySelector('[class*="animate-"]')).toBeNull();
  });

  it("stays silent when the sound is switched off", async () => {
    await answer("bunt", correct, false);
    expect(unlockSound).not.toHaveBeenCalled();
    expect(playSuccessSound).not.toHaveBeenCalled();
  });

  it("keeps the classic design factual: no praise, no animation, no sound", async () => {
    const { container } = await answer("klassisch", correct);
    expect(screen.getByText("Richtig!")).toBeInTheDocument();
    expect(screen.queryByTestId("praise")).not.toBeInTheDocument();
    expect(container.querySelector('[class*="animate-"]')).toBeNull();
    expect(unlockSound).not.toHaveBeenCalled();
    expect(playSuccessSound).not.toHaveBeenCalled();
  });

  it("shows a completion view with praise and numbers in Bunt", async () => {
    await answer("bunt", correct);
    fireEvent.click(screen.getByText("Weiter"));
    expect(await screen.findByText("Klasse gemacht!")).toBeInTheDocument();
    expect(screen.getByTestId("completion-score")).toHaveTextContent("1 von 1 richtig");
    expect(screen.getByRole("button", { name: "Nochmal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zur Übersicht" })).toHaveAttribute("href", "/");
  });

  it("keeps the classic completion line", async () => {
    await answer("klassisch", correct);
    fireEvent.click(screen.getByText("Weiter"));
    expect(await screen.findByText("Fertig! 1 von 1 richtig.")).toBeInTheDocument();
    expect(screen.queryByText("Klasse gemacht!")).not.toBeInTheDocument();
  });

  it("marks the language for its accent colour", async () => {
    const { container } = await answer("bunt", correct);
    expect(container.querySelector('[data-language="latein"]')).not.toBeNull();
  });
});
