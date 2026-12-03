"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { GrammarTopics, GrammarTrainer } from "@/components/grammar/grammar-trainer";
import { isTopic } from "@/lib/latin/tasks";

function Grammar() {
  const topic = useSearchParams().get("topic");
  if (topic === null) return <GrammarTopics />;
  if (!isTopic(topic)) return <p className="text-destructive">Ungültiger Link.</p>;
  return <GrammarTrainer key={topic} topic={topic} />;
}

/** Latein-Formentrainer (ALE-99): Themenwahl oder eine Runde zu einem Thema. */
export default function GrammatikPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Grammar />
    </Suspense>
  );
}
