"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { StatsView } from "@/components/stats/stats-view";
import { IRREVERSIBLE } from "@/components/admin/user-list";
import { api, jsonInit } from "@/lib/client";
import { LANGUAGES, LANGUAGE_LABELS, type Language } from "@/lib/types";

interface UserDetailData {
  id: string;
  remoteUser: string | null;
  displayName: string;
  legacy: boolean;
  isAdmin: boolean;
  classId: string | null;
  classes: { id: string; name: string }[];
  textbooks: {
    id: string;
    name: string;
    language: Language;
    lessons: { id: string; name: string; releasedToAll: boolean; defaultVisible: boolean; override: "granted" | "denied" | null }[];
  }[];
  /** ALE-100: freigeschaltete Grammatik (wie beim Lernen). */
  grammar: { all: boolean; unassigned: string[]; skills: { key: string; label: string }[] };
}

// text-base unter md: iOS zoomt bei Schrift unter 16 px beim Antippen hinein
const selectClass = "h-11 rounded-md border bg-transparent px-2 text-base md:h-9 md:text-sm";

/** Ein Benutzer (ALE-91): Klasse (ALE-97), Überschreibung der Freigaben, Lernstand zurücksetzen, Statistik. */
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

  // ALE-97: "wie Klasse" entfernt die Überschreibung, sonst erzwungen frei bzw. gesperrt
  const setOverride = (lessonId: string, value: string) =>
    run(() =>
      api(
        `/api/lessons/${lessonId}/releases/${userId}`,
        value === "" ? { method: "DELETE" } : jsonInit("PUT", { granted: value === "granted" }),
      ),
    );

  const setClass = (classId: string) =>
    run(() => api(`/api/users/${userId}`, jsonInit("PUT", { classId: classId || null })));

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
                <CardTitle>Klasse</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <select aria-label="Klasse" className={selectClass} value={user.classId ?? ""} onChange={(e) => setClass(e.target.value)}>
                  <option value="">Keine Klasse</option>
                  {user.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <p className="text-sm text-muted-foreground">
                  Die Klasse bestimmt Fächer und freigegebene Lektionen. Ohne Klasse gelten nur die für alle freien Lektionen.{" "}
                  <Link href="/admin/klassen" className="underline">
                    Klassen verwalten
                  </Link>
                </p>
              </CardContent>
            </Card>
          )}

          {!user.legacy && (
            <Card>
              <CardHeader>
                <CardTitle>Freigegebene Lektionen</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {user.isAdmin && <p className="text-sm text-muted-foreground">Als Admin sieht dieser Benutzer beim Lernen ohnehin alle Lektionen.</p>}
                <p className="text-sm text-muted-foreground">Standard ist „wie Klasse“. Abweichungen für diesen Benutzer gehen vor, z. B. zum Testen.</p>
                {user.textbooks.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Lektionen angelegt.</p>}
                {user.textbooks.map((tb) => (
                  <div key={tb.id}>
                    <h3 className="text-sm font-medium">
                      {tb.name} <span className="font-normal text-muted-foreground">({LANGUAGE_LABELS[tb.language] ?? tb.language})</span>
                    </h3>
                    <ul className="divide-y">
                      {tb.lessons.map((l) => {
                        const visible = l.override === null ? l.defaultVisible : l.override === "granted";
                        return (
                          <li key={l.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1">
                            <span className="min-w-0 flex-1 break-words">
                              {l.name}{" "}
                              <span data-testid={`visible-${l.id}`} className={visible ? "text-xs text-muted-foreground" : "text-xs font-medium"}>
                                {visible ? "frei" : "gesperrt"}
                              </span>
                            </span>
                            <select
                              aria-label={`Freigabe ${l.name}`}
                              className={selectClass}
                              value={l.override ?? ""}
                              onChange={(e) => setOverride(l.id, e.target.value)}
                            >
                              <option value="">{`wie Klasse (${l.defaultVisible ? "frei" : "gesperrt"})`}</option>
                              <option value="granted">immer frei</option>
                              <option value="denied">immer gesperrt</option>
                            </select>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Eine gesperrte Lektion ist ausgeblendet. Der Lernstand darin bleibt erhalten.</p>
              </CardContent>
            </Card>
          )}

          {!user.legacy && (
            <Card data-testid="user-grammar">
              <CardHeader>
                <CardTitle>Freigeschaltete Grammatik (Latein)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {user.grammar.all ? (
                  <p>
                    Alles frei (Übergang):{" "}
                    {user.grammar.unassigned.length
                      ? `Diese freigegebenen Latein-Lektionen haben noch keine Grammatik: ${user.grammar.unassigned.join(", ")}.`
                      : "Keine Latein-Lektion freigegeben."}
                  </p>
                ) : (
                  <ul className="list-disc pl-5">
                    {user.grammar.skills.map((s) => (
                      <li key={s.key}>{s.label}</li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">Ergibt sich aus den freigegebenen Lektionen; die Grammatik einer Lektion hakst du unter „Vokabeln verwalten“ in der Lektion an.</p>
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
            <StatsView key={version} endpoint={`/api/users/${user.id}/stats`} languages={LANGUAGES} />
          </section>
        </>
      )}
    </div>
  );
}
