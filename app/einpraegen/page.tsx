"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { StudyList } from "@/components/study/study-list";
import { isLanguage } from "@/lib/types";

function Study() {
  const sp = useSearchParams();
  const language = sp.get("language");
  const lessonId = sp.get("lessonId");
  if (!isLanguage(language) || !lessonId) return <p className="text-destructive">Ungültiger Link.</p>;
  return <StudyList key={`${language}-${lessonId}`} language={language} lessonId={lessonId} />;
}

/** Einprägen (ALE-96): Lektion als Vokabelliste ansehen und abdecken. */
export default function EinpraegenPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Study />
    </Suspense>
  );
}
