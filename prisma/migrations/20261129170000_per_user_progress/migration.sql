-- ALE-91: Lernstand pro Benutzer, Lektionsfreigabe.
-- In einer Transaktion, weil `prisma migrate deploy` SQLite-Migrationen ohne Transaktion ausführt: Ein Abbruch
-- hinterlässt so keine halb migrierte Datenbank. "Lesson" bekommt die neue Spalte per ALTER statt per
-- Tabellen-Neuaufbau (ein DROP TABLE "Lesson" würde über ON DELETE CASCADE die Vokabeln löschen).
-- Die alten Lernstand-Spalten an "Vocab" bleiben stehen und werden nur kopiert.
BEGIN;

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "remoteUser" TEXT,
    "displayName" TEXT NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Progress" (
    "userId" TEXT NOT NULL,
    "vocabId" TEXT NOT NULL,
    "box" INTEGER NOT NULL DEFAULT 1,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "wrongCount" INTEGER NOT NULL DEFAULT 0,
    "lastAskedAt" DATETIME,

    PRIMARY KEY ("userId", "vocabId"),
    CONSTRAINT "Progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Progress_vocabId_fkey" FOREIGN KEY ("vocabId") REFERENCES "Vocab" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LessonRelease" (
    "lessonId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("lessonId", "userId"),
    CONSTRAINT "LessonRelease_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LessonRelease_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_remoteUser_key" ON "User"("remoteUser");

-- CreateIndex
CREATE INDEX "Progress_vocabId_idx" ON "Progress"("vocabId");

-- CreateIndex
CREATE INDEX "LessonRelease_userId_idx" ON "LessonRelease"("userId");

-- AlterTable: neue Lektionen gesperrt, bestehende für alle frei
ALTER TABLE "Lesson" ADD COLUMN "releasedToAll" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Lesson" SET "releasedToAll" = true;

-- Platzhalter "Bisheriger Lernstand", nur wenn es einen gibt
INSERT INTO "User" ("id", "remoteUser", "displayName")
SELECT 'legacy', NULL, 'Bisheriger Lernstand'
WHERE EXISTS (SELECT 1 FROM "Attempt")
   OR EXISTS (SELECT 1 FROM "Vocab" WHERE "box" <> 1 OR "correctCount" > 0 OR "wrongCount" > 0 OR "lastAskedAt" IS NOT NULL);

INSERT INTO "Progress" ("userId", "vocabId", "box", "correctCount", "wrongCount", "lastAskedAt")
SELECT 'legacy', "id", "box", "correctCount", "wrongCount", "lastAskedAt" FROM "Vocab"
WHERE "box" <> 1 OR "correctCount" > 0 OR "wrongCount" > 0 OR "lastAskedAt" IS NOT NULL;

-- RedefineTables: Attempt bekommt die Pflichtspalte userId (Backfill auf den Platzhalter).
-- Keine Tabelle verweist auf "Attempt", das DROP löst also keine Kaskade aus.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE "new_Attempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vocabId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "box" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Attempt_vocabId_fkey" FOREIGN KEY ("vocabId") REFERENCES "Vocab" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Attempt" ("id", "vocabId", "userId", "mode", "correct", "box", "createdAt")
SELECT "id", "vocabId", 'legacy', "mode", "correct", "box", "createdAt" FROM "Attempt";
DROP TABLE "Attempt";
ALTER TABLE "new_Attempt" RENAME TO "Attempt";
CREATE INDEX "Attempt_vocabId_createdAt_idx" ON "Attempt"("vocabId", "createdAt");
CREATE INDEX "Attempt_createdAt_idx" ON "Attempt"("createdAt");
CREATE INDEX "Attempt_userId_createdAt_idx" ON "Attempt"("userId", "createdAt");

COMMIT;
