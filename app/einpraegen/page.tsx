"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { StudyList } from "@/components/study/study-list";
import { isLanguage } from "@/lib/types";

function Study() {
  const sp = useSearchParams();
  const language = sp.get("language");
  const lessonId = sp.get("lessonId");
  if (!isLanguage(language) || !lessonId) {
    return (
      <div className="space-y-2">
        <p className="text-destructive">Ungültiger Link.</p>
        <Link href="/" className="inline-flex min-h-11 items-center underline">
          Zur Startseite
        </Link>
      </div>
    );
  }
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
