import { describe, it, expect } from "vitest";
import {
  dueDayNumber,
  nextBox,
  isDue,
  berlinDayNumber,
  pickSession,
  rankErrors,
  BOX_INTERVAL_DAYS,
  SESSION_LIMIT,
} from "@/lib/leitner";

const H = 60 * 60 * 1000;
const D = 24 * H;

describe("nextBox", () => {
  it("moves up on correct, capped at 5", () => {
    expect(nextBox(1, true)).toBe(2);
    expect(nextBox(4, true)).toBe(5);
    expect(nextBox(5, true)).toBe(5);
  });
  it("falls back to box 1 on wrong", () => {
    expect(nextBox(5, false)).toBe(1);
    expect(nextBox(1, false)).toBe(1);
  });
});

describe("berlinDayNumber", () => {
  it("uses Berlin calendar days regardless of process TZ", () => {
    // 22:30 UTC on 2026-06-10 is 00:30 on 2026-06-11 in Berlin (CEST, UTC+2)
    const a = new Date("2026-06-10T21:30:00Z"); // 23:30 Berlin
    const b = new Date("2026-06-10T22:30:00Z"); // 00:30 Berlin next day
    expect(berlinDayNumber(b) - berlinDayNumber(a)).toBe(1);
  });

  it("counts one day across the spring DST switch", () => {
    const before = new Date("2026-03-28T12:00:00Z");
    const after = new Date("2026-03-29T12:00:00Z");
    expect(berlinDayNumber(after) - berlinDayNumber(before)).toBe(1);
  });

  it("counts one day across the autumn DST switch", () => {
    // 2026-10-25 has 25 hours in Berlin
    const before = new Date("2026-10-24T22:30:00Z"); // 00:30 CEST on 25th
    const after = new Date("2026-10-25T23:30:00Z"); // 00:30 CET on 26th
    expect(berlinDayNumber(after) - berlinDayNumber(before)).toBe(1);
  });
});

describe("isDue", () => {
  const now = new Date("2026-06-10T14:30:00Z"); // 16:30 Berlin

  it("box 1 and never asked cards are always due", () => {
    expect(isDue({ box: 1, lastAskedAt: now }, now)).toBe(true);
    expect(isDue({ box: 3, lastAskedAt: null }, now)).toBe(true);
  });

  it("box 2 learned yesterday 17:00 is due today 16:30", () => {
    const yesterday17 = new Date("2026-06-09T15:00:00Z");
    expect(isDue({ box: 2, lastAskedAt: yesterday17 }, now)).toBe(true);
  });

  it("box 2 learned today is not due", () => {
    expect(isDue({ box: 2, lastAskedAt: new Date(now.getTime() - H) }, now)).toBe(false);
  });

  it("respects the interval of each box at its boundary", () => {
    for (let box = 2; box <= 5; box++) {
      const days = BOX_INTERVAL_DAYS[box - 1];
      expect(isDue({ box, lastAskedAt: new Date(now.getTime() - days * D) }, now)).toBe(true);
      expect(isDue({ box, lastAskedAt: new Date(now.getTime() - (days - 1) * D) }, now)).toBe(false);
    }
  });

  it("late evening vs. just after midnight in Berlin counts as a new day", () => {
    const lastEvening = new Date("2026-06-09T21:30:00Z"); // 23:30 Berlin
    const afterMidnight = new Date("2026-06-09T22:30:00Z"); // 00:30 Berlin
    expect(isDue({ box: 2, lastAskedAt: lastEvening }, afterMidnight)).toBe(true);
  });
});

function card(id: string, box: number, lastAskedAt: Date | null, lessonId = "l1") {
  return { id, box, lastAskedAt, lessonId };
}

describe("pickSession", () => {
  const now = new Date("2026-06-10T14:30:00Z");

  it("leitner: only due cards, lower boxes first, then oldest", () => {
    const cards = [
      card("a", 3, new Date(now.getTime() - 10 * D)),
      card("b", 1, new Date(now.getTime() - 1 * H)),
      card("c", 2, new Date(now.getTime() - 1 * H)), // not due
      card("d", 1, null),
    ];
    expect(pickSession("leitner", cards, now).map((c) => c.id)).toEqual(["d", "b", "a"]);
  });

  it("leitner: limits the session", () => {
    const cards = Array.from({ length: 30 }, (_, i) => card(String(i), 1, null));
    expect(pickSession("leitner", cards, now)).toHaveLength(SESSION_LIMIT);
  });

  it("leitner: optional lesson filter", () => {
    const cards = [card("a", 1, null, "l1"), card("b", 1, null, "l2")];
    expect(pickSession("leitner", cards, now, { lessonId: "l2" }).map((c) => c.id)).toEqual(["b"]);
  });

  it("test: whole lesson, independent of box, without limit", () => {
    const cards = Array.from({ length: 30 }, (_, i) => card(String(i), (i % 5) + 1, now));
    expect(pickSession("test", cards, now)).toHaveLength(30);
  });
});

function att(vocabId: string, correct: boolean, daysAgo: number, now: Date) {
  return { vocabId, correct, createdAt: new Date(now.getTime() - daysAgo * D) };
}

describe("rankErrors", () => {
  const now = new Date("2026-06-10T14:30:00Z");

  it("sorts by wrong answers in the last 30 days", () => {
    const attempts = [
      att("a", false, 1, now),
      att("b", false, 3, now),
      att("b", false, 2, now),
      att("c", true, 1, now),
    ];
    expect(rankErrors(attempts, now)).toEqual(["b", "a"]);
  });

  it("ignores attempts older than 30 days", () => {
    const attempts = [att("a", false, 31, now), att("b", false, 29, now)];
    expect(rankErrors(attempts, now)).toEqual(["b"]);
  });

  it("drops vocabs whose last two attempts were correct", () => {
    const attempts = [
      att("a", false, 5, now),
      att("a", false, 4, now),
      att("a", true, 2, now),
      att("a", true, 1, now),
      att("b", false, 5, now),
      att("b", true, 1, now),
    ];
    expect(rankErrors(attempts, now)).toEqual(["b"]);
  });

  it("returns at most the session limit", () => {
    const attempts = Array.from({ length: 30 }, (_, i) => att(String(i), false, 1, now));
    expect(rankErrors(attempts, now)).toHaveLength(SESSION_LIMIT);
  });
});

describe("dueDayNumber (ALE-104)", () => {
  const day = (iso: string) => berlinDayNumber(new Date(iso));
  const now = new Date("2026-11-29T12:00:00Z");
  it("never asked or box 1: today", () => {
    expect(dueDayNumber({ box: 3, lastAskedAt: null }, now)).toBe(day("2026-11-29T12:00:00Z"));
    expect(dueDayNumber({ box: 1, lastAskedAt: new Date("2026-11-20T12:00:00Z") }, now)).toBe(day("2026-11-29T12:00:00Z"));
  });
  it("box interval in Berlin calendar days, consistent with isDue", () => {
    // 23:30 UTC am 27.11. ist in Berlin schon der 28.11.
    const asked = new Date("2026-11-27T23:30:00Z");
    expect(dueDayNumber({ box: 2, lastAskedAt: asked }, now)).toBe(day("2026-11-29T00:30:00Z"));
    expect(dueDayNumber({ box: 5, lastAskedAt: asked }, now)).toBe(day("2026-11-28T12:00:00Z") + 14);
    for (const box of [2, 3, 4, 5]) {
      const due = dueDayNumber({ box, lastAskedAt: asked }, now);
      expect(isDue({ box, lastAskedAt: asked }, now)).toBe(due <= berlinDayNumber(now));
    }
  });
});
