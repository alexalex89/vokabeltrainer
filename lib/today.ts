/**
 * Heute-Mix (ALE-104): fällige Vokabeln (Karteikasten, höchstens SESSION_LIMIT) und die Runde „Fällige Grammatik“
 * (ROUND_SIZE) in einer Sitzung. Die Grammatik wird gleichmäßig zwischen die Karten verteilt; die Reihenfolge der
 * Karten bleibt (niedrige Fächer zuerst).
 */
export type TodayItem<C, G> = { kind: "vocab"; card: C } | { kind: "grammar"; task: G };

export function mixToday<C, G>(cards: readonly C[], grammar: readonly G[]): TodayItem<C, G>[] {
  const out: TodayItem<C, G>[] = [];
  // nach je `every` Karten eine Grammatikaufgabe; übrige Aufgaben am Ende
  const every = Math.max(1, Math.ceil(cards.length / (grammar.length + 1)));
  let g = 0;
  cards.forEach((card, i) => {
    out.push({ kind: "vocab", card });
    if ((i + 1) % every === 0 && g < grammar.length) out.push({ kind: "grammar", task: grammar[g++] });
  });
  while (g < grammar.length) out.push({ kind: "grammar", task: grammar[g++] });
  return out;
}
