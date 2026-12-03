"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LessonGrammar } from "@/components/grammar/lesson-grammar";

function Lesson() {
  const lessonId = useSearchParams().get("lessonId");
  if (!lessonId) {
    return (
      <div className="space-y-2">
        <p className="text-destructive">Ungültiger Link.</p>
        <Link href="/" className="inline-flex min-h-11 items-center underline">
          Zur Startseite
        </Link>
      </div>
    );
  }
  return <LessonGrammar key={lessonId} lessonId={lessonId} />;
}

/** Grammatik einer Lektion einprägen (ALE-102): was die Lektion neu einführt, vor dem Üben. */
export default function LektionGrammatikPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Lesson />
    </Suspense>
  );
}
