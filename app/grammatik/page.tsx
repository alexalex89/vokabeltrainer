"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { DUE, GrammarTopics, GrammarTrainer, sentenceTopic } from "@/components/grammar/grammar-trainer";
import { isTopic } from "@/lib/latin/tasks";
import { isSentenceExercise } from "@/lib/latin/sentences";

function Grammar() {
  const params = useSearchParams();
  const topic = params.get("topic");
  const satz = params.get("satz");
  if (satz !== null) {
    if (!isSentenceExercise(satz)) return <p className="text-destructive">Ungültiger Link.</p>;
    return <GrammarTrainer key={satz} topic={sentenceTopic(satz)} />;
  }
  if (topic === null) return <GrammarTopics />;
  if (topic === DUE) return <GrammarTrainer key={topic} topic={DUE} />;
  if (!isTopic(topic)) return <p className="text-destructive">Ungültiger Link.</p>;
  return <GrammarTrainer key={topic} topic={topic} />;
}

/** Latein-Formentrainer (ALE-99): Themenwahl, eine Runde zu einem Thema, die fällige Grammatik (ALE-101) oder eine Satzübung (ALE-103). */
export default function GrammatikPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Lade …</p>}>
      <Grammar />
    </Suspense>
  );
}
