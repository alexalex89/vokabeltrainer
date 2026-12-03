-- ALE-100: Grammatik pro Lektion. Nur eine neue Tabelle; bestehende Tabellen und Daten bleiben unverändert.
-- Ohne Zeilen gilt die Übergangsregel (alles frei, lib/latin/skills.ts).
-- CreateTable
CREATE TABLE "LessonSkill" (
    "lessonId" TEXT NOT NULL,
    "skillKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("lessonId", "skillKey"),
    CONSTRAINT "LessonSkill_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

