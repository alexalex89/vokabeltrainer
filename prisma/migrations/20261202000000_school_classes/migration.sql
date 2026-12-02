-- ALE-97: Klassen mit Fächern und Lektionsfreigabe, Einzelfreigaben können auch sperren.
-- In einer Transaktion wie 20261129170000_per_user_progress (prisma migrate deploy führt SQLite-Migrationen ohne
-- Transaktion aus). "User" und "LessonRelease" bekommen ihre Spalten per ALTER statt per Tabellen-Neuaufbau: Ein
-- DROP TABLE "User" würde über ON DELETE CASCADE Lernstand, Antworten und Freigaben löschen.
BEGIN;

-- CreateTable
CREATE TABLE "SchoolClass" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "languages" JSONB NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ClassLessonRelease" (
    "classId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("classId", "lessonId"),
    CONSTRAINT "ClassLessonRelease_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClassLessonRelease_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_name_key" ON "SchoolClass"("name");

-- CreateIndex
CREATE INDEX "ClassLessonRelease_lessonId_idx" ON "ClassLessonRelease"("lessonId");

-- AlterTable: Benutzer ohne Klasse sehen weiter genau das, was sie vorher gesehen haben
ALTER TABLE "User" ADD COLUMN "classId" TEXT CONSTRAINT "User_classId_fkey" REFERENCES "SchoolClass" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: bestehende Einzelfreigaben bleiben Freigaben ("erzwungen frei")
ALTER TABLE "LessonRelease" ADD COLUMN "granted" BOOLEAN NOT NULL DEFAULT true;

COMMIT;
