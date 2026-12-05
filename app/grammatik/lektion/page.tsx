"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LessonGrammar, isTableKind } from "@/components/grammar/lesson-grammar";

function Lesson() {
  const params = useSearchParams();
  const lessonId = params.get("lessonId");
  const tables = params.get("tabellen");
  if (!lessonId || (tables !== null && !isTableKind(tables))) {
    return (
      <div className="space-y-2">
        <p className="text-destructive">Ungültiger Link.</p>
        <Link href="/" className="inline-flex min-h-11 items-center underline">
          Zur Startseite
        </Link>
      </div>
    );
  }
  // ALE-106: ohne `tabellen` die Übersicht, sonst die Tabellen einer Art
  const kind = tables ?? undefined;
  return <LessonGrammar key={`${lessonId}:${kind ?? ""}`} lessonId={lessonId} tables={kind} />;
}

/** Grammatik einer Lektion einprägen (ALE-102): was die Lektion neu einführt, vor dem Üben; Tabellen je Art (ALE-106). */
export default function LektionGrammatikPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Lesson />
    </Suspense>
  );
}
