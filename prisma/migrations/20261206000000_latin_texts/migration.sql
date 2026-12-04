-- ALE-105: KI-Lateintexte. Nur eine neue Tabelle; bestehende Tabellen und Daten bleiben unverändert.
-- CreateTable
CREATE TABLE "LatinText" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "textbookId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "lessonIds" JSONB NOT NULL DEFAULT '[]',
    "sentences" JSONB NOT NULL DEFAULT '[]',
    "translation" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "model" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LatinText_textbookId_fkey" FOREIGN KEY ("textbookId") REFERENCES "Textbook" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LatinText_textbookId_idx" ON "LatinText"("textbookId");
