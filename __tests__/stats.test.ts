import { describe, it, expect } from "vitest";
import { boxHistory, computeStreak, dailyActivity, dayKey, formatDay, tally, type StatAttempt } from "@/lib/stats";
import { berlinDayNumber } from "@/lib/leitner";

// 12:00 Berlin (Winterzeit) = 11:00 UTC
const at = (day: string, time = "11:00") => new Date(`${day}T${time}:00Z`);
const NOW = at("2026-11-29");

function attempt(over: Partial<StatAttempt>): StatAttempt {
  return { vocabId: "v1", mode: "leitner", correct: true, box: null, createdAt: NOW, ...over };
}

describe("dayKey / formatDay", () => {
  it("maps Berlin day numbers to ISO dates independent of the process TZ", () => {
    expect(dayKey(berlinDayNumber(at("2026-11-29")))).toBe("2026-11-29");
    // 23:30 UTC ist in Berlin schon der nächste Tag
    expect(dayKey(berlinDayNumber(at("2026-11-29", "23:30")))).toBe("2026-11-30");
  });

  it("formats labels without Date parsing", () => {
    expect(formatDay("2026-11-29")).toBe("29.11.");
    expect(formatDay("2026-01-05")).toBe("05.01.");
  });
});

describe("computeStreak", () => {
  it("is zero without practice", () => {
    expect(computeStreak([], NOW)).toEqual({ current: 0, longest: 0, practicedToday: false });
  });

  it("counts consecutive days including today", () => {
    const dates = [at("2026-11-27"), at("2026-11-28"), at("2026-11-28", "15:00"), at("2026-11-29")];
    expect(computeStreak(dates, NOW)).toEqual({ current: 3, longest: 3, practicedToday: true });
  });

  it("keeps the streak alive until yesterday when today is not practiced yet", () => {
    expect(computeStreak([at("2026-11-27"), at("2026-11-28")], NOW)).toEqual({ current: 2, longest: 2, practicedToday: false });
  });

  it("breaks after a missed day but remembers the longest streak", () => {
    const dates = [at("2026-11-20"), at("2026-11-21"), at("2026-11-22"), at("2026-11-27")];
    expect(computeStreak(dates, NOW)).toEqual({ current: 0, longest: 3, practicedToday: false });
  });

  it("uses Berlin calendar days (late UTC evening counts for the next Berlin day)", () => {
    // 28.11. 23:30 UTC = 29.11. 00:30 Berlin → heute geübt, gestern nicht
    expect(computeStreak([at("2026-11-28", "23:30")], NOW)).toEqual({ current: 1, longest: 1, practicedToday: true });
  });
});

describe("tally", () => {
  it("counts attempts and correct answers", () => {
    expect(tally([attempt({ correct: true }), attempt({ correct: false }), attempt({ correct: true })])).toEqual({ attempts: 3, correct: 2 });
    expect(tally([])).toEqual({ attempts: 0, correct: 0 });
  });
});

describe("dailyActivity", () => {
  it("returns one entry per day, oldest first, ending today, with distinct vocabs", () => {
    const days = dailyActivity(
      [
        attempt({ vocabId: "a", createdAt: at("2026-11-28") }),
        attempt({ vocabId: "a", correct: false, createdAt: at("2026-11-28", "12:00") }),
        attempt({ vocabId: "b", createdAt: at("2026-11-28", "13:00") }),
        attempt({ vocabId: "a", createdAt: at("2026-11-29") }),
        attempt({ vocabId: "x", createdAt: at("2026-11-01") }), // außerhalb
      ],
      3,
      NOW,
    );
    expect(days).toEqual([
      { day: "2026-11-27", attempts: 0, correct: 0, vocabs: 0 },
      { day: "2026-11-28", attempts: 3, correct: 2, vocabs: 2 },
      { day: "2026-11-29", attempts: 1, correct: 1, vocabs: 1 },
    ]);
  });
});

describe("boxHistory", () => {
  const vocab = (over: Partial<{ id: string; box: number; createdAt: Date }> = {}) => ({
    id: "v1",
    box: 1,
    createdAt: at("2026-11-20"),
    ...over,
  });

  it("starts in box 1 and replays leitner answers without stored box via nextBox", () => {
    const h = boxHistory(
      [vocab({ box: 3 })],
      [
        attempt({ createdAt: at("2026-11-27") }), // → 2
        attempt({ mode: "test", correct: false, createdAt: at("2026-11-27", "12:00") }), // bleibt 2
        attempt({ createdAt: at("2026-11-28") }), // → 3
      ],
      4,
      NOW,
    );
    expect(h).toEqual([
      [1, 0, 0, 0, 0], // 26.
      [0, 1, 0, 0, 0], // 27.
      [0, 0, 1, 0, 0], // 28.
      [0, 0, 1, 0, 0], // heute = echtes Fach
    ]);
  });

  it("uses the stored box as anchor (e.g. after an admin reset)", () => {
    const h = boxHistory(
      [vocab({ box: 2 })],
      [
        attempt({ box: 5, createdAt: at("2026-11-26") }),
        // Admin setzt auf Fach 1, dann eine richtige Antwort
        attempt({ box: 2, createdAt: at("2026-11-28") }),
      ],
      3,
      NOW,
    );
    expect(h).toEqual([
      [0, 0, 0, 0, 1],
      [0, 1, 0, 0, 0],
      [0, 1, 0, 0, 0],
    ]);
  });

  it("errors mode never moves the box and wrong leitner answers go back to box 1", () => {
    const h = boxHistory(
      [vocab({ box: 1 })],
      [
        attempt({ createdAt: at("2026-11-27") }),
        attempt({ mode: "errors", createdAt: at("2026-11-27", "12:00") }),
        attempt({ correct: false, createdAt: at("2026-11-28") }),
      ],
      2,
      NOW,
    );
    expect(h).toEqual([
      [1, 0, 0, 0, 0],
      [1, 0, 0, 0, 0],
    ]);
  });

  it("counts a vocab only from the Berlin day it was created", () => {
    const h = boxHistory([vocab({ id: "old" }), vocab({ id: "new", createdAt: at("2026-11-28", "23:30") })], [], 3, NOW);
    expect(h).toEqual([
      [1, 0, 0, 0, 0],
      [1, 0, 0, 0, 0],
      [2, 0, 0, 0, 0],
    ]);
  });
});
