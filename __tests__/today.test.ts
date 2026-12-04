import { describe, it, expect } from "vitest";
import { mixToday } from "@/lib/today";

/** ALE-104: Heute-Mix – Grammatik gleichmäßig zwischen den Karten, Reihenfolge der Karten bleibt. */
const kinds = (items: ReturnType<typeof mixToday>) => items.map((i) => (i.kind === "vocab" ? `v${i.card}` : `g${i.task}`)).join(" ");

describe("mixToday", () => {
  it("spreads the grammar evenly between the cards", () => {
    const cards = Array.from({ length: 20 }, (_, i) => i + 1);
    const grammar = Array.from({ length: 10 }, (_, i) => i + 1);
    const items = mixToday(cards, grammar);
    expect(items).toHaveLength(30);
    expect(items.filter((i) => i.kind === "vocab").map((i) => (i.kind === "vocab" ? i.card : 0))).toEqual(cards);
    expect(kinds(items).startsWith("v1 v2 g1 v3 v4 g2")).toBe(true);
  });
  it("few cards: the rest of the grammar at the end", () => {
    expect(kinds(mixToday([1, 2], [1, 2, 3]))).toBe("v1 g1 v2 g2 g3");
  });
  it("only vocabs or only grammar", () => {
    expect(kinds(mixToday([1, 2, 3], []))).toBe("v1 v2 v3");
    expect(kinds(mixToday([], [1, 2]))).toBe("g1 g2");
    expect(mixToday([], [])).toEqual([]);
  });
});
