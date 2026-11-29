"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PracticeSession } from "@/components/practice/practice-session";
import { isLanguage, isMode } from "@/lib/types";

function Practice() {
  const sp = useSearchParams();
  const language = sp.get("language");
  const mode = sp.get("mode") ?? "leitner";
  const lessonId = sp.get("lessonId") ?? undefined;
  if (!isLanguage(language) || !isMode(mode)) return <p className="text-destructive">Ungültiger Link.</p>;
  return <PracticeSession key={`${language}-${mode}-${lessonId}`} language={language} mode={mode} lessonId={lessonId} />;
}

export default function LernenPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Practice />
    </Suspense>
  );
}
