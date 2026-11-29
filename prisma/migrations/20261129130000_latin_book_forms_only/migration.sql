-- ALE-86: Das lateinische Schulbuch nennt bei Verben nur die 1. Person Sg. Präsens und bei Substantiven
-- nur das Genus. Der Foto-Import hatte weitere Formen ergänzt, die dadurch abgefragt wurden.
-- Lernstand und Antworten bleiben unverändert.

-- Falls das Lemma als erste Stammform gespeichert wurde, zuerst entfernen.
UPDATE "Vocab" SET "stemForms" = TRIM(SUBSTR("stemForms", INSTR("stemForms", ',') + 1))
WHERE "wordType" = 'verb' AND INSTR("stemForms", ',') > 0
  AND TRIM(SUBSTR("stemForms", 1, INSTR("stemForms", ',') - 1)) = TRIM("term")
  AND "lessonId" IN (SELECT l."id" FROM "Lesson" l JOIN "Textbook" t ON t."id" = l."textbookId" WHERE t."language" = 'latein');

-- Lateinische Verben: nur die erste Stammform bleibt.
UPDATE "Vocab" SET "stemForms" = NULLIF(TRIM(SUBSTR("stemForms", 1, INSTR("stemForms", ',') - 1)), '')
WHERE "wordType" = 'verb' AND INSTR("stemForms", ',') > 0
  AND "lessonId" IN (SELECT l."id" FROM "Lesson" l JOIN "Textbook" t ON t."id" = l."textbookId" WHERE t."language" = 'latein');

-- Lateinische Substantive: kein Genitiv.
UPDATE "Vocab" SET "genitive" = NULL
WHERE "wordType" = 'noun' AND "genitive" IS NOT NULL
  AND "lessonId" IN (SELECT l."id" FROM "Lesson" l JOIN "Textbook" t ON t."id" = l."textbookId" WHERE t."language" = 'latein');
