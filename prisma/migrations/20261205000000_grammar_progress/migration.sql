-- ALE-101: Lernstand pro Fertigkeit und Modus. Nur eine neue Tabelle; bestehende Tabellen und Daten bleiben unverändert.
-- Ohne Zeile gilt Fach 1, fällig (lib/latin/progress.ts).
-- CreateTable
CREATE TABLE "GrammarProgress" (
    "userId" TEXT NOT NULL,
    "skillKey" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "box" INTEGER NOT NULL DEFAULT 1,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "wrongCount" INTEGER NOT NULL DEFAULT 0,
    "lastAskedAt" DATETIME,
    "lastWrongAt" DATETIME,

    PRIMARY KEY ("userId", "skillKey", "mode"),
    CONSTRAINT "GrammarProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

