"use client";

import { Fragment } from "react";
import { describe, isVerbKey, type FeatureKey, type TableRow } from "@/lib/latin/forms";
import { cn } from "@/lib/utils";

/** Raster der Formen-, Muster- und Einordnen-Tabellen (ALE-102, ALE-104): Zeilen Person bzw. Kasus, Spalten Sg./Pl.; Nomen mit leerer Genitiv-Zeile (ALE-106). */

export const VERB_ROWS: [FeatureKey, FeatureKey][] = [
  ["1sg", "1pl"],
  ["2sg", "2pl"],
  ["3sg", "3pl"],
];
/** Schulreihenfolge Nom., (Gen.), Dat., Akk. (ALE-106); der Genitiv ist noch kein Merkmal, siehe GENITIVE_PLACEHOLDER. */
export const NOUN_ROWS: [FeatureKey, FeatureKey][] = [
  ["nom.sg", "nom.pl"],
  ["dat.sg", "dat.pl"],
  ["akk.sg", "akk.pl"],
];
/** ALE-106: leere Genitiv-Zeile in Nomen-Tabellen direkt nach dem Nominativ – wird in einer späteren Lektion gelernt. */
const GENITIVE_PLACEHOLDER = { label: "Gen.", after: "nom.sg" as FeatureKey };
export const rowsFor = (key: FeatureKey) => (isVerbKey(key) ? VERB_ROWS : NOUN_ROWS);
export const rowLabel = (key: FeatureKey) => describe(key).replace(/ (Sg|Pl)\.$/, "");

/** Formentabelle des Wortes: Zeilen Person bzw. Kasus, Spalten Sg./Pl. (Pluralwörter nur Pl.; nur freigeschaltete Zeilen, ALE-100). */
export function FormTable({ rows }: { rows: TableRow[] }) {
  return <FeatureGrid rows={rows} cell={(r) => r.form} testId="form-table" />;
}

/** Markierung „neu“ als Text, nicht nur als Farbe – lesbar in beiden Designs und ohne Farbsehen (ALE-102). */
export function NewBadge() {
  return <span className="ml-1 rounded bg-primary px-1 text-xs font-medium text-primary-foreground">neu</span>;
}

/**
 * Raster der Formen- und Mustertabellen (ALE-102): Zeilen Person bzw. Kasus, Spalten Sg./Pl., Sg. nur wenn vorhanden.
 * `marked` hebt eine Zeile mit „neu“ hervor. Drei Spalten ohne feste Breiten, damit es auf dem Handy ohne Querscrollen passt.
 */
export function FeatureGrid<R extends { key: FeatureKey }>({
  rows,
  cell,
  marked,
  testId,
}: {
  rows: readonly R[];
  cell: (row: R) => React.ReactNode;
  marked?: (row: R) => boolean;
  testId?: string;
}) {
  if (!rows.length) return null;
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const grid = rowsFor(rows[0].key).filter(([sg, pl]) => byKey.has(sg) || byKey.has(pl));
  const hasSg = grid.some(([sg]) => byKey.has(sg));
  const show = (key: FeatureKey) => {
    const row = byKey.get(key);
    return row && cell(row);
  };
  const nouns = !isVerbKey(rows[0].key);
  const genitive = (
    <tr className="border-t" data-placeholder>
      <th className="py-1 pr-2 text-left font-normal text-muted-foreground">
        {GENITIVE_PLACEHOLDER.label}
        <span className="sr-only">kommt später</span>
      </th>
      {hasSg && <td className="py-1 pr-2" />}
      <td className="py-1" />
    </tr>
  );
  return (
    <table className="w-full text-sm" data-testid={testId}>
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-1 font-normal" />
          {hasSg && <th className="py-1 font-normal">Sg.</th>}
          <th className="py-1 font-normal">Pl.</th>
        </tr>
      </thead>
      <tbody>
        {nouns && !grid.some(([sg]) => sg === GENITIVE_PLACEHOLDER.after) && genitive}
        {grid.map(([sg, pl]) => {
          const isNew = !!marked && [byKey.get(sg), byKey.get(pl)].some((r) => r && marked(r));
          return (
            <Fragment key={sg}>
              <tr className={cn("border-t", isNew && "bg-muted")} data-new={isNew || undefined}>
                <th className="py-1 pr-2 text-left font-normal text-muted-foreground">
                  {rowLabel(sg)}
                  {isNew && <NewBadge />}
                </th>
                {hasSg && <td className="py-1 pr-2">{show(sg)}</td>}
                <td className="py-1">{show(pl)}</td>
              </tr>
              {nouns && sg === GENITIVE_PLACEHOLDER.after && genitive}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
