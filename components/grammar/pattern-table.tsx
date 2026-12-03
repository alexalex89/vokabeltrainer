import { FeatureGrid, NewBadge } from "@/components/grammar/grammar-trainer";
import type { PatternRow, PatternTable as Pattern } from "@/lib/latin/patterns";

function Form({ row }: { row: PatternRow }) {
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

/** Mustertabelle (ALE-102): Stamm normal, Endung fett hinter einem Trennstrich; neue Zeilen und Tabellen mit „neu“. */
export function PatternTable({ table }: { table: Pattern }) {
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
      <FeatureGrid rows={table.rows} cell={(r) => <Form row={r} />} marked={(r) => r.isNew} />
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
