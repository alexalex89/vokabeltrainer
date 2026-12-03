-- ALE-99: Latein-Formentrainer. Nur neue Tabellen; bestehende Tabellen und Daten bleiben unverändert.
-- LatinLexeme wird beim ersten Laden der Übungen bzw. der Admin-Liste befüllt (lib/latin/lexemes.ts).
-- CreateTable
CREATE TABLE "LatinLexeme" (
    "vocabId" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "paradigm" TEXT,
    "stem" TEXT,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'auto',
    "fingerprint" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LatinLexeme_vocabId_fkey" FOREIGN KEY ("vocabId") REFERENCES "Vocab" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GrammarAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "skillKey" TEXT NOT NULL,
    "taskType" TEXT NOT NULL,
    "vocabId" TEXT,
    "features" JSONB NOT NULL DEFAULT '{}',
    "correct" BOOLEAN NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GrammarAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GrammarAttempt_vocabId_fkey" FOREIGN KEY ("vocabId") REFERENCES "Vocab" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "GrammarAttempt_userId_createdAt_idx" ON "GrammarAttempt"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "GrammarAttempt_vocabId_idx" ON "GrammarAttempt"("vocabId");

