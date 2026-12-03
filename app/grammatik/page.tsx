"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DUE, GrammarTopics, GrammarTrainer } from "@/components/grammar/grammar-trainer";
import { isTopic } from "@/lib/latin/tasks";

function Grammar() {
  const topic = useSearchParams().get("topic");
  if (topic === null) return <GrammarTopics />;
  if (topic === DUE) return <GrammarTrainer key={topic} topic={DUE} />;
  if (!isTopic(topic)) return <p className="text-destructive">Ungültiger Link.</p>;
  return <GrammarTrainer key={topic} topic={topic} />;
}

/** Latein-Formentrainer (ALE-99): Themenwahl, eine Runde zu einem Thema oder die fällige Grammatik (ALE-101). */
export default function GrammatikPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Grammar />
    </Suspense>
  );
}
