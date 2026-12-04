"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PracticeSession } from "@/components/practice/practice-session";
import { isLanguage } from "@/lib/types";

function Today() {
  const language = useSearchParams().get("language");
  if (!isLanguage(language)) return <p className="text-destructive">Ungültiger Link.</p>;
  // Grammatik gibt es nur für Latein; andere Fächer: reiner Vokabelmix
  return <PracticeSession key={language} language={language} mode="leitner" withGrammar={language === "latein"} />;
}

/** Heute-Mix (ALE-104): fällige Vokabeln mit fälliger Grammatik gemischt. */
export default function HeutePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Today />
    </Suspense>
  );
}
