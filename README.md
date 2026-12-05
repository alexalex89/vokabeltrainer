# Vokabeltrainer

Selbst gehosteter Vokabeltrainer für Latein, Englisch und Französisch mit Leitner-System, Testmodus,
Fehlerliste, Statistik und Lernserie sowie Foto- und CSV-Import.

## Funktionen

- **Leitner-System** mit 5 Fächern: richtig → ein Fach weiter, falsch → zurück in Fach 1.
  Fällig nach Kalendertagen (Europe/Berlin): Fach 1 immer, Fach 2 nach 1, Fach 3 nach 3,
  Fach 4 nach 7, Fach 5 nach 14 Tagen. Optional auf eine Lektion beschränkbar.
- **Abfrage per Eintippen**
  - Latein: Latein wird angezeigt, Deutsch wird eingetippt; Verben zusätzlich mit Stammformen,
    Substantive mit Genitiv und Genus.
  - Englisch: Deutsch wird angezeigt, Englisch wird eingetippt; unregelmäßige Verben zusätzlich
    mit Simple Past und Past Participle.
  - Französisch: Deutsch wird angezeigt, Französisch wird eingetippt; Substantive zusätzlich mit
    dem Genus (m/f), wenn es hinterlegt ist.
- **Testmodus:** eine Lektion komplett abfragen, unabhängig vom Fach (ändert keine Fächer).
- **Fehlerliste:** die am häufigsten falsch beantworteten Vokabeln der letzten 30 Tage. Eine Vokabel
  fällt heraus, wenn sie zweimal hintereinander richtig beantwortet wurde.
- **Statistik** (`/statistik`) je Sprache, wahlweise je Lektion, für die letzten 14, 30 oder 90
  Tage: Trefferquote (im Zeitraum und insgesamt), geübte Vokabeln pro Tag, Verteilung auf die
  Fächer am Ende jedes Tages und eine Tabelle je Lektion (aktuelle Fächer, Antworten, Trefferquote
  über die gesamte Historie). Tage sind Kalendertage in Europe/Berlin.
- **Latein-Formentrainer** (`/grammatik`): Formen bestimmen (alle passenden Bestimmungen antippen),
  bilden (ohne Längenzeichen) und in einer Formenkette umformen. Themen: Verbformen (Präsens Aktiv
  der a-, e-, i-, kons. und kons. Konjugation mit i-Erweiterung), esse/posse (auch Komposita wie
  adesse), Nominativ/Akkusativ, Dativ (a-, o- und kons. Deklination), alles gemischt. Die Formen
  erzeugt ein Regelgenerator im Code aus den Vokabeln der freigegebenen Lektionen, keine KI. Jedes
  Wort wird dafür klassifiziert (Tabelle `LatinLexeme`); Wörter, die sich nicht sicher bestimmen
  lassen (z. B. kons. Deklination ohne ausgeschriebenen Genitiv), kommen nicht in Übungen. Welche
  Wörter übersprungen werden und warum, zeigt die Lektionsverwaltung. Bei Fehlern gibt es die
  Formentabelle des Wortes und, wenn die Antwort eine andere Form desselben Wortes ist, eine Diagnose.
  **Grammatik pro Lektion:** In der Lektionsverwaltung hakt der Admin an, welche Grammatik eine
  Latein-Lektion einführt (Kasus, Deklinationen, Personen, Konjugationen, esse/posse; Katalog in
  `lib/latin/skills.ts`, Tabelle `LessonSkill`). Mit der Freigabe der Lektion wird sie freigeschaltet:
  Themen, Aufgaben, Chips, Bewertung („alle antippen“ zählt nur freigeschaltete Bestimmungen) und
  Formentabelle richten sich danach. Solange eine freigegebene Latein-Lektion keine Grammatik hat, ist
  für den Lernenden noch alles frei (Übergang). Das Benutzerdetail zeigt die freigeschaltete Grammatik.
  **Nachschlagen** (`/grammatik/nachschlagen`, auch direkt von der Startseite): Formentabelle jedes
  übbaren Wortes, kurze selbst formulierte Regeln mit Endungen und Fallen sowie **Mustertabellen** –
  pro Deklination bzw. Konjugation (Neutra eigene Tabelle) ein festes Beispielwort aus dem Code
  (`lib/latin/patterns.ts`), die Formen erzeugt der Generator, Stamm und Endung getrennt (außer
  esse/posse). **Grammatik einer Lektion** (`/grammatik/lektion`, Startseite „Grammatik ansehen“):
  was eine Latein-Lektion gegenüber den Lektionen davor im selben Buch neu einführt – Regeln und „Jetzt üben“
  zu den passenden Themen; ganz oben führen „Deklination (Nomen)“ und „Konjugation (Verben)“
  (`&tabellen=deklination|konjugation`) zu den Mustertabellen mit markierten neuen Zeilen und bis zu drei
  Wörtern der Lektion mit Formentabelle, je Art getrennt. Überall nur freigeschaltete Grammatik, auch in der API. Nomen-Tabellen stehen in der Reihenfolge Nom., Gen.,
  Dat., Akk.; der Genitiv ist eine leere Zeile, bis er in einer späteren Lektion dazukommt.
- **Lernserie:** aufeinanderfolgende Tage mit mindestens einer Antwort (Vokabeln oder Formentrainer), über alle Sprachen. Wer heute
  noch nicht geübt hat, behält die Serie bis gestern; ein ausgelassener Tag beendet sie. Die
  Startseite zeigt die aktuelle Serie, die Statistik zusätzlich die längste.
- **Foto-Import** über die OpenAI-API (Vision, Structured Outputs). Pro Schulbuch lässt sich das
  Seitenlayout als Hinweis für den Prompt hinterlegen. Bei Latein werden nur Formen übernommen, die
  auf dem Foto stehen; fehlende Stammformen oder Genitive ergänzt der Import nicht. Vor dem Speichern
  kommt immer eine Prüfansicht. Unterstützt werden JPEG, PNG, WebP und GIF bis 10 MB; Fotos werden
  im Browser auf max. 2000 px verkleinert.
- **CSV-Import und -Export** (Trennzeichen `;`, UTF-8), ebenfalls mit Prüfansicht.
- **Verwaltung** von Schulbüchern, Lektionen und Vokabeln.

### Grenzen der Statistik

- Grundlage ist das Antwort-Log. Wer eine Vokabel, Lektion oder ein Schulbuch löscht, löscht auch
  deren Antworten; sie fehlen danach in Statistik und Lernserie.
- Jede neue Antwort speichert das Fach danach. Für Antworten aus der Zeit davor wird der Verlauf aus dem
  Leitner-System nachgerechnet (Start in Fach 1).
- Wird ein Fach in der Verwaltung direkt geändert, zeigt der Verlauf bis zur nächsten Antwort auf
  diese Vokabel noch das alte Fach. Der heutige Tag zeigt immer das aktuelle Fach.
- Statistik und Lernserie werden bei jedem Aufruf aus allen gespeicherten Antworten berechnet. Für
  einen Lernenden und SQLite ist das ausreichend schnell; bei sehr großer Historie wäre eine
  Verdichtung nach Tagen der nächste Schritt.

## Bewertung

- Groß-/Kleinschreibung und Leerzeichen am Rand werden ignoriert.
- Deutsch: Eine der hinterlegten Bedeutungen genügt. Klammerteile sind optional
  („(sich) freuen“ = „freuen“). Ab 5 Buchstaben wird ein Tippfehler akzeptiert, die richtige
  Schreibweise wird angezeigt.
- Lateinische Formen sowie englische Wörter und Formen müssen exakt stimmen. Längenzeichen werden
  ignoriert.
- Französische Wörter müssen exakt stimmen, Akzente zählen („ecole“ statt „école“ ist falsch).
  Typografische Apostrophe („l’école“, wie sie die Handy-Tastatur setzt) gelten wie „'“, die Ligaturen
  „œ“/„æ“ dürfen als „oe“/„ae“ getippt werden. Im
  Französischen gibt es kein Neutrum; Genus „n“ wird beim Speichern abgelehnt. Alternativen werden mit `/` oder `;` hinterlegt („was/were“), und eine davon genügt. Bei
  englischen Verben ist ein führendes „to“ optional.
- Hinterlegt wird nur, was im Buch steht, und alles Hinterlegte wird abgefragt. Nennt das Buch bei
  einem Verb nur „moneō“, wird nur diese Form erwartet; nennt es bei einem Substantiv nur das Genus,
  bleibt der Genitiv leer.
- Stammformen werden ohne den angezeigten Begriff hinterlegt („moneō“ oder „laudō, laudāvī,
  laudātum“). Ein abgekürzter Genitiv („-ī“) akzeptiert die Abkürzung oder eine ausgeschriebene
  Form, die mit dem Wortanfang des Begriffs (ohne die letzten zwei Buchstaben) beginnt und auf die
  Endung endet.
- Pflichtfelder ohne hinterlegten Wert (z. B. ein Verb ohne Stammformen) werden nicht abgefragt.
- Das Genus wird über die Auswahl m/f/n abgefragt, alles andere wird eingetippt.
- Bedeutungen werden durch Komma oder Semikolon getrennt. Kommas in Klammern gehören zur
  Bedeutung („sich freuen (über, an)“).
- Bekannte Grenzen: Die Tippfehler-Toleranz akzeptiert auch echte Nachbarwörter („legen“ statt
  „liegen“), und „ae/oe/ue/ss“ statt Umlaut bzw. ß zählt als Fehler. Bei zweibuchstabigen Begriffen
  mit abgekürztem Genitiv („ōs, -ōris“) wird nur die Abkürzung akzeptiert. Der Foto-Import schreibt
  einen abgekürzten Genitiv vom Foto deshalb voll aus.

## CSV-Format

```
begriff;bedeutungen;wortart;stammformen;genitiv;genus;unregelmaessig;simple_past;past_participle;beispiel
servus;Sklave, Diener;substantiv;;servī;m;;;;
laudāre;loben, preisen;verb;laudō, laudāvī, laudātum;;;;;;
monēre;(er)mahnen, erinnern;verb;moneō;;;;;;
ōrātor;der Redner;substantiv;;;m;;;;
to go;gehen;verb;;;;ja;went;gone;
```

`wortart`: `verb`, `substantiv` oder `sonstige`. Mehrere Bedeutungen trennst du mit Komma.

Sammel-Export: In der Verwaltung lassen sich Lektionen, auch aus mehreren Büchern, markieren und mit
„CSV exportieren“ als eine Datei herunterladen (höchstens 200 Lektionen). Vorne stehen dann die Spalten
`buch` und `lektion`, danach folgt das obige Format. Der CSV-Import ignoriert diese beiden Spalten; alle
Zeilen landen in der Lektion, in die importiert wird.

## Betrieb

Docker-Image: `ghcr.io/alexalex89/vokabeltrainer:latest` (amd64 und arm64).
`docker-compose.yml` zeigt ein Beispiel.

| Variable | Bedeutung |
|---|---|
| `DATABASE_URL` | SQLite-Datei, Default im Image `file:/data/vokabeltrainer.db` |
| `OPENAI_API_KEY` | Eigener Key für den Foto-Import. Ohne Key läuft alles außer dem Foto-Import. |
| `OPENAI_MODEL` | Optional, Default `gpt-4.1-mini` |
| `ADMIN_API_KEY` | Optional. Schlüssel für Automationen (z. B. Agents) ohne Pangolin-Benutzer, im Header `X-Api-Key`. Gilt wie die Rolle `Admin`. Leer = abgeschaltet. Erzeugen z. B. mit `openssl rand -hex 32`. |

- Die Datenbank liegt im Volume `/data`. Bei einem Bind-Mount muss das Verzeichnis der uid 1001
  gehören.
- Migrationen laufen beim Containerstart (`prisma migrate deploy`).
- SQLite läuft im Standard-Journal-Modus (kein WAL), es gibt also keine abgekoppelte `-wal`-Datei.
  Eine Kopie der Datei in Ruhe ist vollständig.
- Health-Check: `GET /api/health`.
- **Anmeldung:** Die App selbst hat kein Login. Nach außen ist sie nur hinter einem Login-Proxy
  (Pangolin) freigegeben; ohne ihn wäre unter anderem der Foto-Import (und damit der OpenAI-Key) frei
  nutzbar. Läuft die Sitzung am Proxy ab, zeigt die App „Deine Anmeldung ist abgelaufen“ mit dem Knopf
  „Neu anmelden“, der die Seite neu lädt und damit zur Anmeldung des Proxys führt.
- **Rollen:** Die App liest die Rolle aus dem Header `Remote-Role`, den Pangolin bei Anmeldung mit einem
  Pangolin-Benutzer setzt (mehrere Rollen kommagetrennt). Nur die Rolle `Admin` (Groß-/Kleinschreibung egal) darf verwalten (Bücher,
  Lektionen, Vokabeln, Import, Export, Benutzer, Freigaben). Alle anderen mit Pangolin-Benutzer, also die Rolle
  `Vokabeln`, dürfen lernen und ihre Statistik sehen. Ohne Admin-Rolle fehlt der Menüpunkt
  „Verwalten“, `/admin` zeigt „Keine Berechtigung“ und die Verwaltungs-API antwortet mit 403
  (`proxy.ts`, deny-by-default: nur die Lern- und Statistik-API ist frei). Mutationen laufen nur über `/api`;
  eine Server Action müsste die Rolle selbst prüfen (`lib/auth.ts`).
- **API-Key:** Mit gesetztem `ADMIN_API_KEY` darf eine Anfrage mit passendem Header `X-Api-Key` alles, was die Rolle
  `Admin` darf. Einen eigenen Lernstand hat sie nicht (kein `Remote-User`). Vor der App muss Pangolin die Anfrage
  trotzdem durchlassen, z. B. mit einem Resource Access Token.
- **Eigener Lernstand:** Jeder Pangolin-Benutzer (Header `Remote-User`, Anzeigename aus `Remote-Name`) hat
  seinen eigenen Lernstand: Fächer, Zähler, Antworten, Fehlerliste, Statistik und Lernserie. Er wird beim
  ersten Aufruf angelegt. Zugänge ohne Benutzer (PIN, Passwort, Freigabelink) bekommen beim Lernen nur die
  Meldung, dass sie ein eigenes Konto brauchen, und schreiben keine Daten.
- **Klassen** (`/admin/klassen`): Ein Admin legt Klassen an und stellt je Klasse die Fächer (Latein, Englisch,
  Französisch) und die freigegebenen Lektionen ein. Jeder Benutzer gehört zu höchstens einer Klasse
  (Zuordnung in „Benutzer verwalten“). Benutzer einer Klasse sehen nur deren Fächer. Wird eine Klasse
  gelöscht, sind ihre Benutzer ohne Klasse; der Lernstand bleibt.
- **Lektionsfreigabe:** Neue Lektionen sind gesperrt. Was ein Benutzer sieht:
  - ohne Klasse: Lektionen, die „für alle frei“ sind (wie vor den Klassen);
  - mit Klasse: Lektionen, die für seine Klasse oder für alle frei sind, sofern das Fach in der Klasse aktiv ist;
  - in „Benutzer verwalten“ lässt sich das pro Lektion überschreiben („immer frei“ / „immer gesperrt“, z. B. zum
    Testen); „immer frei“ zeigt auch das Fach dieser Lektion an.

  Eine entzogene Freigabe blendet die Lektion aus, der Lernstand darin bleibt. Admins sehen beim Lernen alle
  Lektionen und alle Fächer.
- **Benutzerverwaltung** (`/admin/benutzer`): Liste aller Benutzer, die den Trainer schon genutzt haben, mit
  Statistik je Benutzer; Lernstand einzeln oder für alle zurücksetzen (nicht rückgängig zu machen).
- **Bisheriger Lernstand:** Der gemeinsame Lernstand von vor der Umstellung liegt nach dem Update beim
  Platzhalter „Bisheriger Lernstand“. Zuordnen in dieser Reihenfolge: Der Lernende öffnet den Trainer einmal,
  ohne eine Karte zu beantworten; ein Admin ordnet ihm in „Benutzer verwalten“ den bisherigen Lernstand zu;
  erst dann üben. Wer schon eigenen Lernstand hat, muss vorher zurückgesetzt werden.
- **Voraussetzung dafür:** Pangolin (Badger) entfernt vom Client mitgeschickte `Remote-*`-Header vor der
  Prüfung jeder Anfrage. Dem Header ist aber nur zu trauen, wenn die App **ausschließlich über Pangolin**
  erreichbar ist: Der Container-Port darf weder öffentlich noch im LAN noch für andere Container erreichbar
  sein, nur für Newt bzw. Pangolin. Außerdem muss die Pangolin-Ressource die Anmeldung aktiv haben. Regeln, die
  für einzelne Pfade (Manifest, Icons) die Anmeldung umgehen, sind unkritisch.
- Lokal ohne Proxy gibt es weder Lernstand noch Verwaltung. Zum Testen die Header selbst setzen, z. B. per
  Browser-Erweiterung oder `curl -H 'Remote-User: test' -H 'Remote-Role: Admin'`.

### Installation als App (PWA)

- Auf dem Handy über „Zum Startbildschirm hinzufügen“ (iOS Safari) bzw. „App installieren“ (Android
  Chrome). Manifest: `public/manifest.webmanifest`, Icons: `public/icons/` (erzeugt mit
  `node scripts/generate-icons.mjs`; nutzt `sharp`, das mit Next.js installiert wird).
- Der Manifest-Link trägt `crossorigin="use-credentials"`, damit der Browser das Manifest mit dem
  Cookie des Login-Proxys lädt. Lässt sich die App trotzdem nicht installieren, braucht der Proxy eine
  Ausnahme ohne Login für `/manifest.webmanifest`, `/icons/*` und `/sw.js` (enthalten keine Daten).
- Der Service Worker (`public/sw.js`) zeigt nur eine verständliche Seite „Keine Verbindung“, wenn
  das Öffnen einer Seite ohne Netz scheitert. Er cacht nichts, auch keine API-Antworten; Üben ohne
  Verbindung geht nicht, weil die Antworten auf dem Server geprüft werden. Zum Entfernen `sw.js` durch
  einen Worker ersetzen, der `self.registration.unregister()` aufruft.

## Entwicklung

```bash
corepack enable
pnpm install
cp .env.example .env
pnpm db:generate
pnpm prisma migrate deploy
pnpm dev
```

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:tz`.
