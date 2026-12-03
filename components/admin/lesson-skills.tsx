"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client";
import { SKILL_CATALOG, SKILL_GROUPS, SKILL_GROUP_LABELS, isSentenceSkillKey, unlockedFrom, type SkillKey } from "@/lib/latin/skills";
import { SENTENCE_EXERCISE_LABELS, availableExercises } from "@/lib/latin/sentences";
import { TOPIC_LABELS, availableTopics } from "@/lib/latin/tasks";

/**
 * Grammatik einer Latein-Lektion (ALE-100): Der Admin hakt an, welche Fertigkeiten die Lektion einführt. Jeder Haken
 * wird sofort gespeichert. Mit der Freigabe der Lektion wird diese Grammatik für die Lernenden freigeschaltet.
 */
export function LessonSkills({ lessonId }: { lessonId: string }) {
  const [skills, setSkills] = useState<SkillKey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ skills: SkillKey[] }>(`/api/lessons/${lessonId}/skills`)
      .then((r) => !cancelled && (setSkills(r.skills), setError(null)))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  async function toggle(key: SkillKey, on: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ skills: SkillKey[] }>(`/api/lessons/${lessonId}/skills/${encodeURIComponent(key)}`, { method: on ? "PUT" : "DELETE" });
      setSkills(r.skills);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!skills) return error ? <p className="text-sm text-destructive">{error}</p> : null;
  const topics = skills.length ? availableTopics(unlockedFrom([{ skills }])).map((t) => TOPIC_LABELS[t]) : [];
  // ALE-103: Satzübungen, sobald eine Satz-Fertigkeit angehakt ist
  const sentenceTicked = skills.some(isSentenceSkillKey);
  const exercises = availableExercises(unlockedFrom([{ skills }])).map((e) => SENTENCE_EXERCISE_LABELS[e]);

  return (
    <Card data-testid="lesson-skills">
      <CardHeader>
        <CardTitle>Grammatik dieser Lektion ({skills.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Hake an, welche Grammatik diese Lektion einführt. Mit der Freigabe der Lektion wird sie freigeschaltet. Solange eine freigegebene Latein-Lektion keine
          Grammatik hat, ist für ihre Lernenden noch alles frei – ordne deshalb jeder Lektion ihre Grammatik zu, bei Lektionen ohne neue Grammatik eine schon
          eingeführte. Ein Kasus gilt für alle freien Deklinationen, eine Person für alle freien Konjugationen. Hakst du in einer Lektion einen Kasus ohne
          Deklination (bzw. eine Person ohne Konjugation) an, bringt diese Lektion alle Deklinationen (bzw. Konjugationen) mit – zum Einschränken hier
          auch die Deklinationen anhaken.
        </p>
        {error && <p className="text-destructive">{error}</p>}
        {SKILL_GROUPS.map((group) => (
          <fieldset key={group} className="space-y-1">
            <legend className="font-medium">{SKILL_GROUP_LABELS[group]}</legend>
            {SKILL_CATALOG.filter((s) => s.group === group).map((s) => (
              <label key={s.key} className="flex min-h-11 cursor-pointer items-center gap-3 md:min-h-8">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={skills.includes(s.key)}
                  disabled={busy}
                  onChange={(e) => toggle(s.key, e.target.checked)}
                />
                <span>{s.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <p className="text-muted-foreground" data-testid="lesson-skill-topics">
          {skills.length === 0
            ? "Noch keine Grammatik angehakt."
            : `Themen allein mit dieser Lektion: ${topics.length ? topics.join(", ") : "keine (Kasus bzw. Person fehlt)"}.`}
        </p>
        {sentenceTicked && (
          <p className="text-muted-foreground" data-testid="lesson-skill-sentences">
            Satzübungen allein mit dieser Lektion: {exercises.length ? exercises.join(", ") : "keine"}. Eine Satz-Fertigkeit wirkt erst, wenn auch ihre Formen frei
            sind (Nominativ und 3. Person, beim Objekt sein Kasus) – auch aus früheren Lektionen.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
