"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { StatsView } from "@/components/stats/stats-view";
import { IRREVERSIBLE } from "@/components/admin/user-list";
import { api } from "@/lib/client";
import { LANGUAGE_LABELS, type Language } from "@/lib/types";

interface UserDetailData {
  id: string;
  remoteUser: string | null;
  displayName: string;
  legacy: boolean;
  isAdmin: boolean;
  textbooks: {
    id: string;
    name: string;
    language: Language;
    lessons: { id: string; name: string; releasedToAll: boolean; releasedToUser: boolean }[];
  }[];
}

/** Ein Benutzer (ALE-91): Einzelfreigaben, Lernstand zurücksetzen, Statistik. */
export function UserDetail({ userId }: { userId: string }) {
  const router = useRouter();
  const [user, setUser] = useState<UserDetailData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  // Statistik nach dem Zurücksetzen neu laden
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    api<UserDetailData>(`/api/users/${userId}`)
      .then(setUser)
      .catch((e: Error) => setError(e));
  }, [userId]);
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

  const reset = () => {
    if (!user) return;
    const what = user.legacy
      ? `Bisherigen Lernstand löschen? Er kann danach keinem Benutzer mehr zugeordnet werden. ${IRREVERSIBLE}`
      : `Lernstand von „${user.displayName}“ zurücksetzen? Fächer, Zähler, Antworten, Statistik und Lernserie werden gelöscht, Freigaben bleiben. ${IRREVERSIBLE}`;
    if (!confirm(what)) return;
    setError(null);
    api(`/api/users/${user.id}/progress`, { method: "DELETE" })
      .then(() => (user.legacy ? router.push("/admin/benutzer") : setVersion((v) => v + 1)))
      .catch((e: Error) => setError(e));
  };

  const toggle = (lessonId: string, on: boolean) =>
    run(() => api(`/api/lessons/${lessonId}/releases/${userId}`, { method: on ? "PUT" : "DELETE" }));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/admin/benutzer" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline">
          ← Benutzer verwalten
        </Link>
        <h1 className="text-xl font-semibold break-all">{user?.displayName ?? "Benutzer"}</h1>
        {user && !user.legacy && user.displayName !== user.remoteUser && <p className="text-sm break-all text-muted-foreground">{user.remoteUser}</p>}
      </div>
      {error && <ErrorMessage error={error} />}

      {user && (
        <>
          {!user.legacy && (
            <Card>
              <CardHeader>
                <CardTitle>Freigegebene Lektionen</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {user.isAdmin && <p className="text-sm text-muted-foreground">Als Admin sieht dieser Benutzer beim Lernen ohnehin alle Lektionen.</p>}
                {user.textbooks.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Lektionen angelegt.</p>}
                {user.textbooks.map((tb) => (
                  <div key={tb.id}>
                    <h3 className="text-sm font-medium">
                      {tb.name} <span className="font-normal text-muted-foreground">({LANGUAGE_LABELS[tb.language] ?? tb.language})</span>
                    </h3>
                    <ul className="divide-y">
                      {tb.lessons.map((l) => (
                        <li key={l.id}>
                          <label className="flex min-h-11 items-center gap-3">
                            <input
                              type="checkbox"
                              className="size-5 shrink-0 accent-primary"
                              checked={l.releasedToAll || l.releasedToUser}
                              disabled={l.releasedToAll}
                              onChange={(e) => toggle(l.id, e.target.checked)}
                            />
                            <span className="min-w-0 break-words">{l.name}</span>
                            {l.releasedToAll && <span className="text-xs text-muted-foreground">für alle frei</span>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Eine entzogene Freigabe blendet die Lektion aus. Der Lernstand darin bleibt erhalten.</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {user.legacy ? "Löscht den bisherigen gemeinsamen Lernstand." : "Löscht Fächer, Zähler, Antworten, Statistik und Lernserie dieses Benutzers."} {IRREVERSIBLE}
              </p>
              <Button variant="destructive" className="h-11 md:h-9" onClick={reset}>
                {user.legacy ? "Bisherigen Lernstand löschen" : "Lernstand zurücksetzen"}
              </Button>
            </CardContent>
          </Card>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Statistik</h2>
            <p className="text-sm text-muted-foreground">Alle Lektionen, auch gesperrte.</p>
            <StatsView key={version} endpoint={`/api/users/${user.id}/stats`} />
          </section>
        </>
      )}
    </div>
  );
}
