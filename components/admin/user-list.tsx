"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { api } from "@/lib/client";
import { formatBerlinDate } from "@/lib/stats";

export interface UserSummary {
  id: string;
  remoteUser: string | null;
  displayName: string;
  legacy: boolean;
  isAdmin: boolean;
  /** Klasse (ALE-97), null = keine. */
  className: string | null;
  vocabs: number;
  due: number;
  lastPracticedAt: string | null;
  hasProgress: boolean;
}

export const IRREVERSIBLE = "Das kann nicht rückgängig gemacht werden.";

/** Benutzerverwaltung (ALE-91): alle, die den Trainer schon genutzt haben, plus der bisherige gemeinsame Lernstand. */
export function UserList() {
  const [users, setUsers] = useState<UserSummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(() => {
    api<UserSummary[]>("/api/users")
      .then(setUsers)
      .catch((e: Error) => setError(e));
  }, []);
  useEffect(load, [load]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    }
    load();
  }

  const resetAll = () => {
    if (!confirm(`Lernstand ALLER Benutzer zurücksetzen? Fächer, Zähler, Antworten, Statistik und Lernserien werden gelöscht, auch der bisherige Lernstand. ${IRREVERSIBLE}`)) return;
    run(() => api("/api/users/progress", { method: "DELETE" }));
  };

  const legacy = users?.find((u) => u.legacy);
  const people = users?.filter((u) => !u.legacy) ?? [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex flex-wrap gap-x-4">
          <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline">
            ← Vokabeln verwalten
          </Link>
          <Link href="/admin/klassen" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline">
            Klassen verwalten
          </Link>
        </div>
        <h1 className="text-xl font-semibold">Benutzer verwalten</h1>
        <p className="text-sm text-muted-foreground">Hier erscheint jeder, der den Trainer mit seinem eigenen Konto geöffnet hat.</p>
      </div>
      {error && <ErrorMessage error={error} />}

      {legacy && <LegacyCard legacy={legacy} candidates={people.filter((u) => !u.hasProgress)} run={run} />}

      {users && people.length === 0 && <p className="text-muted-foreground">Noch niemand hat den Trainer mit eigenem Konto genutzt.</p>}

      <ul className="space-y-3">
        {people.map((u) => (
          <li key={u.id}>
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <Link href={`/admin/benutzer/${u.id}`} className="inline-flex min-h-11 items-center font-medium break-all underline-offset-2 hover:underline">
                    {u.displayName}
                  </Link>
                  {u.displayName !== u.remoteUser && <div className="text-xs break-all text-muted-foreground">{u.remoteUser}</div>}
                </div>
                <dl className="flex flex-wrap gap-4 text-sm" data-testid={`summary-${u.id}`}>
                  <Stat label="Klasse" value={u.className ?? "keine"} />
                  <Stat label="Vokabeln" value={String(u.vocabs)} />
                  <Stat label="fällig" value={String(u.due)} />
                  <Stat label="zuletzt geübt" value={u.lastPracticedAt ? formatBerlinDate(u.lastPracticedAt) : "noch nie"} />
                </dl>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      {users && users.length > 0 && (
        <Card>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">Setzt den Lernstand aller Benutzer zurück. Benutzer und Freigaben bleiben. {IRREVERSIBLE}</p>
            <Button variant="destructive" className="h-11 md:h-9" onClick={resetAll}>
              Lernstand aller zurücksetzen
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/** Der gemeinsame Lernstand von vor ALE-91 wartet auf seine Zuordnung zu einem Benutzer ohne eigenen Lernstand. */
function LegacyCard({ legacy, candidates, run }: { legacy: UserSummary; candidates: UserSummary[]; run: (a: () => Promise<unknown>) => void }) {
  const [target, setTarget] = useState("");
  const assign = () => {
    const user = candidates.find((u) => u.id === target);
    if (!user || !confirm(`Bisherigen Lernstand „${user.displayName}“ zuordnen?`)) return;
    run(() => api(`/api/users/${user.id}/legacy`, { method: "POST" }));
  };
  return (
    <Card className="border-primary">
      <CardContent className="space-y-3">
        <div>
          <h2 className="font-medium">Bisheriger Lernstand</h2>
          <p className="text-sm text-muted-foreground">
            Der gemeinsame Lernstand von vor der Umstellung ({legacy.lastPracticedAt ? `zuletzt geübt ${formatBerlinDate(legacy.lastPracticedAt)}` : "ohne Antworten"}). Ordne ihn
            einem Benutzer zu, der noch nicht geübt hat: Er öffnet den Trainer einmal, ohne eine Karte zu beantworten, dann erscheint er hier.
          </p>
        </div>
        {candidates.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Benutzer für den bisherigen Lernstand"
              className="h-11 min-w-0 flex-1 rounded-md border bg-transparent px-2 text-base md:h-9 md:text-sm"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Benutzer wählen …</option>
              {candidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
            <Button className="h-11 md:h-9" disabled={!target} onClick={assign}>
              Zuordnen
            </Button>
          </div>
        ) : (
          <p className="text-sm">Kein Benutzer ohne eigenen Lernstand vorhanden. Setze ggf. den Lernstand des Benutzers erst zurück.</p>
        )}
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href={`/admin/benutzer/${legacy.id}`}>Statistik ansehen</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
