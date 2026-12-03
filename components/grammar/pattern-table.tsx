import { rowLabel, rowsFor } from "@/components/grammar/grammar-trainer";
import type { PatternRow, PatternTable as Pattern } from "@/lib/latin/patterns";
import { cn } from "@/lib/utils";

/** Markierung „neu“ als Text, nicht nur als Farbe – lesbar in beiden Designs und ohne Farbsehen. */
function NewBadge() {
  return <span className="ml-1 rounded bg-primary px-1 text-xs font-medium text-primary-foreground">neu</span>;
}

function Form({ row }: { row: PatternRow | undefined }) {
  if (!row) return null;
  if (!row.ending) return <>{row.stem}</>;
  return (
    <>
      {row.stem}
      <span aria-hidden className="text-muted-foreground">
        -
      </span>
      <span className="font-semibold">{row.ending}</span>
    </>
  );
}

/**
 * Mustertabelle (ALE-102): Zeilen Kasus bzw. Person, Spalten Sg./Pl., Stamm normal und Endung fett hinter einem
 * Trennstrich. Drei Spalten ohne feste Breiten, damit sie auf dem Handy ohne Querscrollen passt.
 */
export function PatternTable({ table }: { table: Pattern }) {
  const byKey = new Map(table.rows.map((r) => [r.key, r]));
  const grid = rowsFor(table.rows[0].key).filter(([sg, pl]) => byKey.has(sg) || byKey.has(pl));
  return (
    <section className="space-y-1" data-testid="pattern-table" data-paradigm={table.paradigm}>
      <h3 className="font-medium break-words">
        {table.label}
        {table.isNew && <NewBadge />}
      </h3>
      <p className="text-sm text-muted-foreground break-words">
        {table.term} – {table.meaning}
        {table.irregular && " · unregelmäßig, ganz auswendig lernen"}
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="py-1 font-normal" />
            <th className="py-1 font-normal">Sg.</th>
            <th className="py-1 font-normal">Pl.</th>
          </tr>
        </thead>
        <tbody>
          {grid.map(([sg, pl]) => {
            const isNew = !!(byKey.get(sg)?.isNew || byKey.get(pl)?.isNew);
            return (
              <tr key={sg} className={cn("border-t", isNew && "bg-muted")} data-new={isNew || undefined}>
                <th className="py-1 pr-2 text-left font-normal text-muted-foreground">
                  {rowLabel(sg)}
                  {isNew && <NewBadge />}
                </th>
                <td className="py-1 pr-2 break-words">
                  <Form row={byKey.get(sg)} />
                </td>
                <td className="py-1 break-words">
                  <Form row={byKey.get(pl)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function PatternTables({ tables }: { tables: Pattern[] }) {
  return (
    <div className="space-y-5">
      {tables.map((t) => (
        <PatternTable key={t.id} table={t} />
      ))}
    </div>
  );
}
