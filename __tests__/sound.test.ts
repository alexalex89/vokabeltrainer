import { describe, it, expect, vi, afterEach } from "vitest";

function fakeAudioContext(initial: AudioContextState) {
  const osc = () => ({ type: "", frequency: { value: 0 }, connect: vi.fn((n: unknown) => n), start: vi.fn(), stop: vi.fn() });
  const gain = () => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn((n: unknown) => n) });
  const instance = {
    state: initial as AudioContextState,
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => {
      instance.state = "running";
    }),
    createOscillator: vi.fn(osc),
    createGain: vi.fn(gain),
  };
  return { Ctor: vi.fn(function () { return instance; }), instance };
}

describe("sound (ALE-89)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("unlocks the audio context within the tap and plays two short tones afterwards", async () => {
    const { Ctor, instance } = fakeAudioContext("suspended");
    vi.stubGlobal("AudioContext", Ctor);
    const { unlockSound, playSuccessSound } = await import("@/lib/sound");
    unlockSound();
    expect(instance.resume).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    playSuccessSound();
    expect(instance.createOscillator).toHaveBeenCalledTimes(2);
  });

  it("waits for a resume that is still running instead of dropping the tone", async () => {
    const { Ctor, instance } = fakeAudioContext("suspended");
    instance.resume.mockImplementation(() => new Promise<void>((r) => setTimeout(() => { instance.state = "running"; r(); }, 0)));
    vi.stubGlobal("AudioContext", Ctor);
    const { unlockSound, playSuccessSound } = await import("@/lib/sound");
    unlockSound();
    playSuccessSound();
    expect(instance.createOscillator).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 5));
    expect(instance.createOscillator).toHaveBeenCalledTimes(2);
  });

  it("does nothing without Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { unlockSound, playSuccessSound } = await import("@/lib/sound");
    expect(() => {
      unlockSound();
      playSuccessSound();
    }).not.toThrow();
  });
});
