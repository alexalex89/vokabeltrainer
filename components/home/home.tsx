"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { useDesign } from "@/components/design/design-provider";
import { DesignSettings } from "@/components/design/design-settings";
import { api } from "@/lib/client";
import type { Streak } from "@/lib/stats";
import { LANGUAGE_LABELS, type Language } from "@/lib/types";
import { NO_SUBJECTS_MESSAGE, useLearnerLanguages } from "@/components/learner-languages";
import { cn } from "@/lib/utils";
import { DUE, DUE_LABEL, LOOKUP_HREF, QUICK_TOPICS, topicHref, useGrammarTopics } from "@/components/grammar/grammar-trainer";
import { TOPIC_LABELS } from "@/lib/latin/tasks";
import { SESSION_LIMIT } from "@/lib/leitner";

interface Overview {
  total: number;
  boxes: number[];
  due: number;
  errors: number;
  /** `grammar`: Latein-Lektion mit Fertigkeiten (ALE-102). */
  lessons: { id: string; name: string; textbookName: string; count: number; grammar: boolean }[];
  streak: Streak;
}

// text-base unter md: iOS zoomt bei Schrift unter 16 px beim Antippen hinein
const selectClass = "h-11 w-full rounded-md border bg-transparent px-2 text-base md:h-9 md:text-sm";

/** `canManage`: Link zur Verwaltung anbieten (nur Rolle Admin). */
export function Home({ canManage = false }: { canManage?: boolean }) {
  // ALE-97: nur die Fächer des Benutzers (Klasse); erst danach die Übersicht laden, damit nichts flackert
  const { languages, error: languagesError } = useLearnerLanguages();
  const [chosen, setLanguage] = useState<Language | null>(null);
  const language = chosen && languages?.includes(chosen) ? chosen : (languages?.[0] ?? null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [leitnerLesson, setLeitnerLesson] = useState("");
  const [testLesson, setTestLesson] = useState("");
  const [studyLesson, setStudyLesson] = useState("");
  const [grammarLesson, setGrammarLesson] = useState("");
  const { design } = useDesign();
  // ALE-100: Grammatik-Karte nur mit freigeschalteten Themen; Fehler beim Laden blenden nur die Karte aus
  const { topics: grammarTopics } = useGrammarTopics(language === "latein");
  const quickTopics = QUICK_TOPICS.filter((t) => grammarTopics?.includes(t));
  const hasTopics = !!grammarTopics?.length;
  // ALE-102: Lektionen mit Grammatik haben eine Lektionsseite, auch wenn noch kein Thema übbar ist (z. B. nur eine Deklination)
  const grammarLessons = overview?.lessons.filter((l) => l.grammar) ?? [];

  useEffect(() => {
    if (!language) return;
    let cancelled = false;
    api<Overview>(`/api/overview?language=${language}`)
      .then((o) => {
        if (cancelled) return;
        setOverview(o);
        setError(null);
        setLeitnerLesson("");
        setTestLesson(o.lessons[0]?.id ?? "");
        setStudyLesson(o.lessons.find((l) => l.count > 0)?.id ?? "");
        setGrammarLesson(o.lessons.find((l) => l.grammar)?.id ?? "");
      })
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [language]);

  const todayCards = Math.min(overview?.due ?? 0, SESSION_LIMIT);

  const link = (mode: string, lessonId?: string) =>
    `/lernen?language=${language}&mode=${mode}${lessonId ? `&lessonId=${encodeURIComponent(lessonId)}` : ""}`;

  return (
    <div className="space-y-6">
      <div className="flex gap-2" role="tablist">
        {(languages ?? []).map((l) => (
          <Button
            key={l}
            role="tab"
            data-language={l}
            // Bunt: jede Sprache in ihrer Akzentfarbe, die gewählte gefüllt
            className="h-11 md:h-9 bunt:border-2 bunt:border-(--lang) bunt:text-(color:--lang) bunt:aria-selected:bg-(--lang) bunt:aria-selected:text-white bunt:aria-[selected=false]:hover:text-(color:--lang)"
            aria-selected={language === l}
            variant={language === l ? "default" : "outline"}
            onClick={() => setLanguage(l)}
          >
            {LANGUAGE_LABELS[l]}
          </Button>
        ))}
      </div>

      {(error ?? languagesError) && <ErrorMessage error={(error ?? languagesError)!} />}

      {languages && languages.length === 0 && (
        <Card>
          <CardContent className="py-6">{NO_SUBJECTS_MESSAGE}</CardContent>
        </Card>
      )}

      {overview && (overview.streak.current > 0 || overview.streak.longest > 0) && design === "bunt" && <BuntStreak streak={overview.streak} />}

      {overview && (overview.streak.current > 0 || overview.streak.longest > 0) && design !== "bunt" && (
        <p className="text-sm" data-testid="home-streak">
          {overview.streak.current > 0 ? (
            <>
              Lernserie: <span className="font-semibold">{overview.streak.current === 1 ? "1 Tag" : `${overview.streak.current} Tage`}</span>
              {!overview.streak.practicedToday && " – heute noch üben!"}
            </>
          ) : (
            "Heute üben, um eine neue Lernserie zu starten."
          )}{" "}
          <Link href="/statistik" className="text-muted-foreground underline">
            Statistik
          </Link>
        </p>
      )}

      {overview && language && overview.total === 0 && (
        <Card>
          <CardContent className="py-6">
            Noch keine Vokabeln für {LANGUAGE_LABELS[language]}.
            {canManage ? (
              <>
                {" "}
                <Link href="/admin" className="underline">
                  Jetzt Vokabeln anlegen
                </Link>
              </>
            ) : (
              // ALE-91: neue Lektionen sind gesperrt, bis ein Admin sie freischaltet
              " Sobald eine Lektion für dich freigeschaltet ist, erscheint sie hier."
            )}
          </CardContent>
        </Card>
      )}

      {overview && language && overview.total > 0 && (
        <>
          {/* ALE-104: Heute-Mix aus fälligen Vokabeln und fälliger Grammatik (nur Latein hat Grammatik) */}
          {language === "latein" && (
            <Card data-testid="today-card">
              <CardHeader>
                <CardTitle>Heute</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {/* die Runde nimmt höchstens SESSION_LIMIT Karten */}
                  {todayCards === 0 && hasTopics
                    ? "Fällige Grammatik"
                    : `${todayCards === 1 ? "1 fällige Vokabel" : `${todayCards} fällige Vokabeln`}${hasTopics ? " und fällige Grammatik" : ""}`}{" "}
                  in einer Runde.
                </p>
                <Button asChild className={cn("h-11 w-full md:h-9", overview.due === 0 && !hasTopics && "pointer-events-none opacity-50")}>
                  <Link href={`/heute?language=${language}`}>Heute lernen</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Karteikasten</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-5 gap-1 text-center sm:gap-2">
                {overview.boxes.map((count, i) => (
                  <div key={i} className="rounded-md border px-1 py-2 sm:p-2">
                    <div className="text-xs text-muted-foreground">Fach {i + 1}</div>
                    <div className="text-xl font-semibold">{count}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* ALE-99: Latein-Formentrainer mit Schnellstart, nur freigeschaltete Themen (ALE-100) */}
          {language === "latein" && (hasTopics || grammarLessons.length > 0) && (
            <Card data-testid="grammar-card">
              <CardHeader>
                <CardTitle>Grammatik: Formen üben</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {hasTopics && (
                  <>
                    <p className="text-sm text-muted-foreground">Formen bestimmen, bilden und umformen – mit den Wörtern deiner Lektionen.</p>
                    {/* ALE-101: Wiederholen nach Lernstand pro Fertigkeit */}
                    <Button asChild className="h-11 w-full md:h-9">
                      <Link href={topicHref(DUE)}>{DUE_LABEL}</Link>
                    </Button>
                  </>
                )}
                {quickTopics.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {quickTopics.map((t) => (
                      <Button key={t} asChild className="h-11 md:h-9">
                        <Link href={topicHref(t)}>{TOPIC_LABELS[t]}</Link>
                      </Button>
                    ))}
                  </div>
                )}
                <div className={cn("grid gap-2", hasTopics && "grid-cols-2")}>
                  {hasTopics && (
                    <Button asChild variant="secondary" className="h-11 md:h-9">
                      <Link href="/grammatik">Alle Themen</Link>
                    </Button>
                  )}
                  {/* ALE-102: Regeln und Mustertabellen direkt von der Startseite */}
                  <Button asChild variant="secondary" className="h-11 md:h-9">
                    <Link href={LOOKUP_HREF}>Nachschlagen</Link>
                  </Button>
                </div>
                {/* ALE-102: hier statt beim Einprägen, dessen Auswahl nur Lektionen mit Vokabeln kennt */}
                {grammarLessons.length > 0 && (
                  <>
                    <select className={selectClass} value={grammarLesson} onChange={(e) => setGrammarLesson(e.target.value)} aria-label="Lektion für Grammatik">
                      {grammarLessons.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.textbookName} – {l.name}
                        </option>
                      ))}
                    </select>
                    <Button asChild variant="secondary" className="h-11 w-full md:h-9">
                      <Link href={`/grammatik/lektion?lessonId=${encodeURIComponent(grammarLesson)}`}>Grammatik ansehen</Link>
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* ALE-96: erst ansehen und einprägen, dann abfragen */}
          <Card>
            <CardHeader>
              <CardTitle>Einprägen</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Vokabeln einer Lektion ansehen und abdecken – wie im Buch. Ändert deinen Lernstand nicht.</p>
              <select className={selectClass} value={studyLesson} onChange={(e) => setStudyLesson(e.target.value)} aria-label="Lektion zum Einprägen">
                {/* Leere Lektionen gibt es nichts einzuprägen */}
                {overview.lessons.filter((l) => l.count > 0).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.textbookName} – {l.name} ({l.count})
                  </option>
                ))}
              </select>
              <Button asChild variant="secondary" className="h-11 w-full md:h-9">
                <Link href={`/einpraegen?language=${language}&lessonId=${encodeURIComponent(studyLesson)}`}>Lektion ansehen</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Abfragen (Karteikasten)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <select className={selectClass} value={leitnerLesson} onChange={(e) => setLeitnerLesson(e.target.value)} aria-label="Lektion für Abfragen">
                <option value="">Alle Lektionen</option>
                {overview.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.textbookName} – {l.name}
                  </option>
                ))}
              </select>
              <Button asChild className={cn("h-11 w-full md:h-9", overview.due === 0 && !leitnerLesson && "pointer-events-none opacity-50")}>
                <Link href={link("leitner", leitnerLesson)}>
                  {leitnerLesson ? "Fällige Vokabeln abfragen" : `${overview.due} fällige Vokabeln abfragen`}
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Testmodus</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Eine Lektion komplett abfragen, unabhängig vom Fach.</p>
              <select className={selectClass} value={testLesson} onChange={(e) => setTestLesson(e.target.value)} aria-label="Lektion für Testmodus">
                {overview.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.textbookName} – {l.name} ({l.count})
                  </option>
                ))}
              </select>
              <Button asChild variant="secondary" className="h-11 w-full md:h-9">
                <Link href={link("test", testLesson)}>Test starten</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fehlerliste</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Die am häufigsten falsch beantworteten Vokabeln der letzten 30 Tage.</p>
              <Button asChild variant="secondary" className={cn("h-11 w-full md:h-9", overview.errors === 0 && "pointer-events-none opacity-50")}>
                <Link href={link("errors")}>{overview.errors} Vokabeln üben</Link>
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      <DesignSettings />
    </div>
  );
}

/** Lernserie im Design „Bunt“: groß und mit Flamme, damit sie motiviert (ALE-89). */
function BuntStreak({ streak }: { streak: Streak }) {
  const active = streak.current > 0;
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm" data-testid="home-streak">
      <Flame aria-hidden className={cn("size-8 shrink-0", active ? "text-(color:--lang-latein)" : "text-muted-foreground")} />
      <div className="min-w-0 flex-1">
        {active ? (
          <>
            <div className="text-xl font-semibold">{streak.current === 1 ? "1 Tag Lernserie" : `${streak.current} Tage Lernserie`}</div>
            <div className="text-sm text-muted-foreground">{streak.practicedToday ? "Heute schon geübt – stark!" : "Damit sie hält: heute noch üben!"}</div>
          </>
        ) : (
          <div className="font-medium">Heute üben, um eine neue Lernserie zu starten.</div>
        )}
      </div>
      <Link href="/statistik" className="inline-flex min-h-11 shrink-0 items-center text-sm text-muted-foreground underline">
        Statistik
      </Link>
    </div>
  );
}
