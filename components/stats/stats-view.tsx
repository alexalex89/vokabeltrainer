"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { api } from "@/lib/client";
import { formatDay, type DayActivity, type Streak, type Tally } from "@/lib/stats";
import { LANGUAGE_LABELS, type Language } from "@/lib/types";
import { NO_SUBJECTS_MESSAGE, useLearnerLanguages } from "@/components/learner-languages";
import { cn } from "@/lib/utils";
import type { SkillRow } from "@/lib/user-stats";

interface Stats {
  streak: Streak;
  totals: Tally;
  recent: Tally;
  days: (DayActivity & { boxes: number[] })[];
  lessons: (Tally & { id: string; name: string; textbookName: string; count: number; boxes: number[] })[];
  /** Latein (ALE-104): Lernstand pro Fertigkeit × Modus; andere Fächer leer. */
  skills?: SkillRow[];
}

const MODE_LABELS: Record<SkillRow["mode"], string> = { erkennen: "Erkennen", bilden: "Bilden" };

const RANGES = [14, 30, 90] as const;
/** Fach 1–5: eine Blautönung hell → dunkel (geordnete Stufen, auf hellem Grund mind. 2:1). */
const BOX_COLORS = ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#104281"] as const;
const BAR_COLOR = "#2a78d6";
// text-base unter md: iOS zoomt bei Schrift unter 16 px beim Antippen hinein
const selectClass = "h-11 rounded-md border bg-transparent px-2 text-base md:h-9 md:text-sm";

function percent(t: Tally): string {
  return t.attempts === 0 ? "–" : `${Math.round((t.correct / t.attempts) * 100)} %`;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Statistik; `endpoint` erlaubt der Benutzerverwaltung (ALE-91), die Statistik eines Benutzers zu zeigen.
 * Fächer: die des angemeldeten Benutzers (`/api/me`, ALE-97) oder fest vorgegeben (`languages`, Benutzerverwaltung).
 */
export function StatsView({ endpoint = "/api/stats", languages: fixedLanguages }: { endpoint?: string; languages?: readonly Language[] } = {}) {
  const { languages, error: languagesError } = useLearnerLanguages(fixedLanguages);
  const [chosen, setLanguage] = useState<Language | null>(null);
  const language = chosen && languages?.includes(chosen) ? chosen : (languages?.[0] ?? null);
  const [lessonId, setLessonId] = useState("");
  const [days, setDays] = useState<number>(30);
  const [stats, setStats] = useState<(Stats & { query: string }) | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const query = `language=${language}&days=${days}${lessonId ? `&lessonId=${encodeURIComponent(lessonId)}` : ""}`;
  // Zahlen eines vorherigen Filters bleiben bis zur neuen Antwort stehen, aber abgedimmt
  const stale = stats !== null && stats.query !== query;

  useEffect(() => {
    if (!language) return;
    let cancelled = false;
    api<Stats>(`${endpoint}?${query}`)
      .then((s) => {
        if (cancelled) return;
        setStats({ ...s, query });
        setError(null);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        // keine Zahlen eines anderen Filters neben der Fehlermeldung stehen lassen
        setStats(null);
        setError(e);
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint, query, language]);

  const switchLanguage = (l: Language) => {
    if (l === language) return;
    setStats(null);
    setLanguage(l);
    setLessonId("");
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-2" role="tablist">
        {(languages ?? []).map((l) => (
          <Button key={l} role="tab" className="h-11 md:h-9" aria-selected={language === l} variant={language === l ? "default" : "outline"} onClick={() => switchLanguage(l)}>
            {LANGUAGE_LABELS[l]}
          </Button>
        ))}
      </div>

      {languagesError && <ErrorMessage error={languagesError} />}
      {languages && languages.length === 0 && <p className="text-muted-foreground">{NO_SUBJECTS_MESSAGE}</p>}

      {error && (
        <ErrorMessage error={error}>
          {lessonId && (
            <Button variant="outline" className="h-11 md:h-9" onClick={() => setLessonId("")}>
              Alle Lektionen anzeigen
            </Button>
          )}
        </ErrorMessage>
      )}

      {stats && (
        <>
          <StreakCard streak={stats.streak} />

          <div className="flex flex-wrap gap-2">
            <select className={cn(selectClass, "min-w-0 flex-1")} value={lessonId} onChange={(e) => setLessonId(e.target.value)} aria-label="Lektion">
              <option value="">Alle Lektionen</option>
              {stats.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.textbookName} – {l.name}
                </option>
              ))}
            </select>
            <select className={selectClass} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Zeitraum">
              {RANGES.map((r) => (
                <option key={r} value={r}>
                  Letzte {r} Tage
                </option>
              ))}
            </select>
          </div>

          <div className={cn("space-y-6 transition-opacity", stale && "opacity-50")} aria-busy={stale} data-testid="stats-body">
          <Card>
            <CardHeader>
              <CardTitle>Trefferquote</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Im Zeitraum</div>
                <div className="text-2xl font-semibold" data-testid="accuracy-recent">
                  {percent(stats.recent)}
                </div>
                <div className="text-xs text-muted-foreground">{plural(stats.recent.attempts, "Antwort", "Antworten")}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Insgesamt</div>
                <div className="text-2xl font-semibold" data-testid="accuracy-total">
                  {percent(stats.totals)}
                </div>
                <div className="text-xs text-muted-foreground">{plural(stats.totals.attempts, "Antwort", "Antworten")}</div>
              </div>
            </CardContent>
          </Card>

          <ActivityChart days={stats.days} />
          <BoxChart days={stats.days} />
          <LessonTable lessons={stats.lessons} selected={lessonId} />
          {!!stats.skills?.length && <SkillList skills={stats.skills} />}
          </div>
        </>
      )}
    </div>
  );
}

function StreakCard({ streak }: { streak: Streak }) {
  const hint = streak.practicedToday
    ? "Heute schon geübt."
    : streak.current > 0
      ? "Heute noch nicht geübt – eine Runde hält die Serie am Laufen."
      : "Heute üben, um eine neue Serie zu starten.";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lernserie</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <div className="text-3xl font-semibold" data-testid="streak-current">
          {plural(streak.current, "Tag", "Tage")}
        </div>
        <p className="text-sm text-muted-foreground">
          {hint} Längste Serie: {plural(streak.longest, "Tag", "Tage")}. Gezählt werden Tage mit Übung in allen Sprachen.
        </p>
      </CardContent>
    </Card>
  );
}

function AxisLabels({ days }: { days: { day: string }[] }) {
  if (days.length === 0) return null;
  return (
    <div className="mt-1 flex justify-between text-xs text-muted-foreground">
      <span>{formatDay(days[0].day)}</span>
      <span>{formatDay(days[days.length - 1].day)}</span>
    </div>
  );
}

const CHART_HEIGHT = 128;
// Bei 90 Balken auf einem Handy (~280 px) würden 2-px-Lücken die Hälfte der Breite fressen
const barGap = (n: number) => (n > 30 ? "gap-px" : "gap-0.5");

function ActivityChart({ days }: { days: Stats["days"] }) {
  const max = Math.max(1, ...days.map((d) => d.vocabs));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Geübte Vokabeln pro Tag</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={cn("flex items-end", barGap(days.length))} style={{ height: CHART_HEIGHT }} role="img" aria-label="Geübte Vokabeln pro Tag, Werte in der Tabelle darunter">
          {days.map((d) => (
            <div
              key={d.day}
              className="flex h-full flex-1 items-end hover:bg-muted"
              title={`${formatDay(d.day)}: ${plural(d.vocabs, "Vokabel", "Vokabeln")}, ${plural(d.attempts, "Antwort", "Antworten")}, ${percent(d)} richtig`}
            >
              {d.vocabs > 0 && <div className="w-full rounded-t" style={{ height: `${(d.vocabs / max) * 100}%`, background: BAR_COLOR }} />}
            </div>
          ))}
        </div>
        <div className="border-t" />
        <AxisLabels days={days} />
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Als Tabelle</summary>
          <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left">
            <thead className="text-muted-foreground">
              <tr>
                <th className="font-normal">Tag</th>
                <th className="font-normal">Vokabeln</th>
                <th className="font-normal">Antworten</th>
                <th className="font-normal">Richtig</th>
              </tr>
            </thead>
            <tbody>
              {days
                .filter((d) => d.attempts > 0)
                .map((d) => (
                  <tr key={d.day}>
                    <td>{formatDay(d.day)}</td>
                    <td>{d.vocabs}</td>
                    <td>{d.attempts}</td>
                    <td>{percent(d)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function BoxLegend() {
  return (
    <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
      {BOX_COLORS.map((c, i) => (
        <span key={c} className="flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm" style={{ background: c }} />
          Fach {i + 1}
        </span>
      ))}
    </div>
  );
}

function BoxChart({ days }: { days: Stats["days"] }) {
  const max = Math.max(1, ...days.map((d) => d.boxes.reduce((a, b) => a + b, 0)));
  const last = days[days.length - 1];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Fächer über die Zeit</CardTitle>
      </CardHeader>
      <CardContent>
        <BoxLegend />
        <div className={cn("flex items-end", barGap(days.length))} style={{ height: CHART_HEIGHT }} role="img" aria-label="Verteilung der Vokabeln auf die Fächer am Ende jedes Tages">
          {days.map((d) => {
            const total = d.boxes.reduce((a, b) => a + b, 0);
            return (
              <div
                key={d.day}
                className="flex h-full flex-1 flex-col justify-end hover:bg-muted"
                title={`${formatDay(d.day)}: ${d.boxes.map((n, i) => `Fach ${i + 1}: ${n}`).join(", ")}`}
              >
                {/* Fach 5 oben, Fach 1 an der Grundlinie; 2px Lücke zwischen den Segmenten */}
                <div className="flex w-full flex-col-reverse gap-[2px]" style={{ height: `${(total / max) * 100}%` }}>
                  {d.boxes.map((n, i) =>
                    n > 0 ? <div key={i} className="w-full last:rounded-t" style={{ flexGrow: n, background: BOX_COLORS[i] }} /> : null,
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="border-t" />
        <AxisLabels days={days} />
        {last && (
          <p className="mt-3 text-sm text-muted-foreground">
            Heute: {last.boxes.map((n, i) => `Fach ${i + 1}: ${n}`).join(" · ")}
          </p>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Als Tabelle</summary>
          <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left" data-testid="box-table">
            <thead className="text-muted-foreground">
              <tr>
                <th className="font-normal">Tag</th>
                {BOX_COLORS.map((_, i) => (
                  <th key={i} className="font-normal">
                    Fach {i + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <td>{formatDay(d.day)}</td>
                  {d.boxes.map((n, i) => (
                    <td key={i}>{n}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function LessonTable({ lessons, selected }: { lessons: Stats["lessons"]; selected: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lektionen</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-left text-sm" data-testid="lesson-table">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">Lektion</th>
              <th className="py-1 font-normal">Vokabeln</th>
              <th className="py-1 font-normal">Fach 1–5</th>
              <th className="py-1 font-normal">Antworten</th>
              <th className="py-1 font-normal">Richtig</th>
            </tr>
          </thead>
          <tbody>
            {lessons.map((l) => (
              <tr key={l.id} className={cn("border-t", l.id === selected && "font-semibold")} aria-current={l.id === selected ? "true" : undefined}>
                <td className="py-1">
                  {l.textbookName} – {l.name}
                </td>
                <td className="py-1">{l.count}</td>
                <td className="py-1 tabular-nums">{l.boxes.join(" / ")}</td>
                <td className="py-1">{l.attempts}</td>
                <td className="py-1">{percent(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

/**
 * Fertigkeiten-Übersicht (ALE-104): je Fertigkeit eine Zeile pro Modus mit Fach, richtig/falsch und Fälligkeit. Als
 * Liste statt Tabelle, damit auf dem Handy nichts quer scrollt.
 */
function SkillList({ skills }: { skills: SkillRow[] }) {
  const groups = skills.reduce<{ key: string; label: string; rows: SkillRow[] }[]>((acc, r) => {
    const last = acc[acc.length - 1];
    if (last?.key === r.skillKey) last.rows.push(r);
    else acc.push({ key: r.skillKey, label: r.label, rows: [r] });
    return acc;
  }, []);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Grammatik: Fertigkeiten</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">Lernstand pro Fertigkeit, unabhängig von Lektion und Zeitraum.</p>
        <ul className="space-y-3 text-sm" data-testid="skill-list">
          {groups.map((g) => (
            <li key={g.key} className="border-t pt-2">
              <div className="font-medium break-words">{g.label}</div>
              {g.rows.map((r) => (
                <div key={r.mode} className="break-words text-muted-foreground" data-testid={`skill-${r.skillKey}-${r.mode}`}>
                  {MODE_LABELS[r.mode]} · Fach {r.box} · {r.correct} richtig / {r.wrong} falsch · {r.due ? <span className="font-medium text-foreground">fällig</span> : `fällig ab ${formatDay(r.dueDay)}`}
                </div>
              ))}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
