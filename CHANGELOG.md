# Änderungsprotokoll

Format: [Keep a Changelog](https://keepachangelog.com/de/) · Versionierung: SemVer.

## [1.24.0] — 2026-12-28

### Neu / Behoben (Bus #266–#270)

- **#268 — Token-spezifische Agent-Sicherheit:** Pro Token ist Pseudonymisierung als `Instanz-Standard`, `Pseudonyme` oder `Klartext` wählbar; Vollautomatik ist additiv pro Token aktivierbar und die bisherige Instanz-Einstellung bleibt als Fallback erhalten. Die Pseudonym-Karte cached nur gemeinsame Stammdaten und ergänzt den Modus pro Request. Kontaktliste, Extraktionsvorschau und Finalisierung folgen denselben Regeln; stabile IDs bleiben immer sichtbar.
- **#268 — Sicherer Empfängerwechsel:** Die Auswahl im Entwurfseditor ändert jetzt `customerId` plus Adress-Snapshot. Frei editierbare Entkopplung des Namens entfällt; die API prüft die neue ID und den passenden Stamm-Namen. Dadurch wird weder eine Rechnung beim alten Kunden belassen noch dessen Profil mit einem anderen Empfänger überschrieben.
- **#268 — Dubletten read-only prüfbar:** Kundenverwaltung zeigt Kandidaten nach normalisierter E-Mail und Name+PLZ mit tatsächlichen Kunden-IDs. Keine automatische Zusammenführung oder ID-Migration ohne gesonderte Referenzprüfung.
- **#270 — Kunden-ID sichtbar:** Tabelle, CSV und Bearbeiten-Dialog zeigen die reale `kundenId` read-only — nicht `kontaktId` oder Debitornummer.
- **#269 — Exaktes Fälligkeitsdatum:** Anlege-Dialog und Entwurfseditor besitzen einen Datumspicker. Leer/ohne Auswahl bleibt Kundenzahlungsziel oder Firmenstandard erhalten; ein exaktes Datum hat Vorrang und wird von `createDraft` validiert.
- **#266 — Banklink ohne Doppelzahlung:** Neuer Endpunkt `POST /api/agent/bankbuchung/:id/verknuepfen` für bereits vollständig bezahlte Ziele. Transaktional, vorzeichen-/betragsgeprüft, mit Idempotenz-Anker und Audit nur bei echter Mutation. Der absolute Bankbetrag wird verlinkt, Bank-/Manuellanteile verschoben, `bezahltBetrag` bleibt unverändert. Das neue `zahlungsneutral`-Flag verhindert eine falsche Betragsänderung beim späteren Reversal; die UI unterscheidet den Löschdialog entsprechend.

### Verifikation

- TypeScript strict, 84/84 Vitest-Tests, Produktionsbuild und Boot-Check. Browser-Klickflüsse für exaktes Datum, Kunden-ID, Dubletten und beide Token-Mutationen. Mehrere unabhängige Diff-Reviews einschließlich Locking-, Datenschutz-, Idempotenz-, Cache- und Reversal-Nachprüfung; zuletzt keine Blocker.

## [1.23.3] — 2026-12-10

### Behoben — Firmen-SMTP und providerseitige Gesendet-Ablage (Bus #260)

- **Kein stilles Überspringen mehr:** `versendeMail()` archiviert jetzt auch ohne explizite `kontoId`. Das IMAP-Konto wird über Standard-Absenderkonto oder eindeutige Zuordnung von Firmen-E-Mail/SMTP-Benutzer/Absender aufgelöst. Der bisherige Guard `ok && e.kontoId` ließ Firmen-SMTP vollständig ohne IMAP-Append.
- **Gemeinsame Archivierung für alle Versandwege:** Postfach, Queue, Abwesenheitsnotizen, normale Belegversendungen und direkter Agenten-Rechnungsversand verwenden dieselbe Funktion `archiviereGesendeteMail`.
- **Fehler werden sichtbar statt still:** Fehlendes Konto/IMAP-Passwort wirft einen Ablagefehler. Append-Probleme und fehlende Kontozuordnung werden als Warnung protokolliert; die lokale Rückfallsicherung bleibt erhalten. SMTP-Erfolg und Archivierungserfolg sind getrennt, damit keine automatischen Doppelversendungen entstehen.
- **Special-Use-konsistent:** Die lokale Kopie landet in demselben Gesendet-Ordner, der auch für den tatsächlichen IMAP-Append verwendet wird.
- **Agenten-Entwürfe bleiben erhalten:** Direkt versendete Agent-Entwürfe werden nicht mehr hart gelöscht, sondern wie bei der Queue als `status=gesendet` mit Inhalt/Anhängen behalten. Versandantworten enthalten optional `warnung`; die Agent-Doku ist aktualisiert.
- **Tests:** Kontozuordnung, Append ohne kontoId, fehlende Zuordnung und lokale Sicherung bei Append-Fehler sind durch neue Regressionen abgedeckt.

## [1.23.2] — 2026-12-04

### Behoben — Mail-Suche und Weiterleiten

- **Suchergebnisse respektieren wieder die sichtbar gewählte Sortierung:** Eine versteckte Relevanz-CASE-Sortierung stufte alte Betreff-Treffer höher als neue Absender-Treffer und übersteuerte „Datum ↓“. Dadurch konnte etwa die aktuelle Mail von „Roland Essler“ bei über 40 Treffern hinter alten Yahoo-/Betreff-Treffern auf einer späteren Seite verschwinden. Datum, Absender und Größe sortieren nun auch während der Suche wie ausgewählt.
- **Robuste Groß-/Kleinschreibung:** Freitext und `from:`/`to:`/`subject:`/`text:` verwenden ausdrücklich normalisierte Kleinschreibung auf beiden Seiten statt sich auf die MySQL-Collation zu verlassen. Absendername, Absenderadresse, Empfänger, Betreff, Text und Anhang-Namen bleiben eingeschlossen. Dieselbe Normalisierung gilt für eigene Versendungen.
- **Weiterleiten übernimmt alle Anhänge:** Der bisherige Handler übergab nur Betreff und Zitat an den Verfassen-Tab. Jetzt werden sämtliche Anhänge über Inline-Inhalt → Post Manager → IMAP vollständig geladen und an Entwurf/Versand übergeben. Ist ein Anhang nicht verfügbar, bricht die Aktion mit sichtbarem Fehler ab statt still eine unvollständige Mail zu öffnen.
- **Tests:** Vitest erfasst nun auch `src/**/*.test.ts`; neue Regressionen decken die Essler-Suchkonstellation, Sortierungs-Schutz, mehrere Anhänge, Fehlerabbruch und Mails ohne Anhang ab. Der Browser-Klickfluss prüft zusätzlich die tatsächlich gespeicherte Entwurfs-Payload inklusive PDF-Base64.

## [1.23.1] — 2026-12-04

### Behoben

- **PDF-Export aller Berichte:** Der Berichtsrenderer übergibt die mitgelieferte DejaVu-Schrift jetzt bereits im PDFKit-Konstruktor. Dadurch sucht PDFKit im Produktionsbundle nicht mehr vorzeitig nach der von esbuild nicht enthaltenen `dist/data/Helvetica.afm` (`ENOENT`). Der Fix gilt für die Berichtszentrale, Kanzlei-/Paketexporte und die Agent-API; ein gebündelter Produktions-Smoke erzeugt nachweislich ein PDF ohne diese AFM-Datei.

## [1.23.0] — 2026-12-04

### Gemeinsamer Kontaktstamm (Bus #236)

- **Eine Kartei für Kontakte, Kunden und Lieferanten:** Typ-Auswahl inklusive „Kunde + Lieferant“, getrennte Straße/Hausnummer, Finanz-, Zahlungs- und Bemerkungsfelder sowie mehrere Zusatzadressen pro Kontakt.
- **Bestands-IDs bleiben stabil:** `kunden_id` und `lieferant_id` am Stammkontakt übernehmen die bisherigen `customers.id`/`suppliers.id`; Rechnungen, Angebote, Bestellungen, Lieferscheine, Serien und Zeitnachweise behalten ihre Referenzen.
- **Idempotente Datenmigration:** Dedupe zuerst über normalisierte E-Mail, danach Name + PLZ. Historische Dubletten mit bereits vergebenen Rollen-IDs werden nicht zusammengeführt; die Alttabellen bleiben als Migrationsquelle und ID-Historie erhalten.
- **Alle operativen Module auf den Stamm umgestellt:** Kunden-/Lieferanten-Router, Belege, Importe, Mail, Post Manager, Berichte, Lager, Kalender, Zeiterfassung, Pseudonymisierung und Agent-API. Bestehende Fremdschlüssel werden nach der Datenmigration auf den Stamm umgezogen.
- **Schutz vor Datenverlust:** Stammkontakte werden archiviert statt hart gelöscht; Zusatzadressen bleiben separat verwaltbar. Der bisherige Agent-Endpunkt `DELETE /kontakt/:id` dokumentiert dieses Verhalten ausdrücklich.
- **DATEV:** Eine explizit gepflegte Kreditornummer hat Vorrang vor der bisherigen Startnummer-plus-ID-Regel.

## [1.22.4] — 2026-11-26

### Sicherheits-Runde (Bus #213/#215/#217/#218)

- **#213 Gesendet-Ablage:** APPEND mit Special-Use-Ordnerwahl + Retry (Backoff), und bei anhaltendem Fehler **lokale Rückfallsicherung** in `mail_mails` (Ordner „Gesendet (lokal)") mit sichtbarem `ablageFehler`-Banner — gesendete Mails gehen NIE mehr spurlos verloren.
- **#215 Beleg-Text:** harte Laufzeitgrenze (25 s) mit sauberem HTTP 408 statt Endlos-Hänger; pro-Kommando-Timeout 20 s.
- **#217 DSGVO-Importfilter:** medizinische Dokumente werden nicht mehr automatisch als Beleg angelegt — nur bei echten Rechnungs-Signalen. Blockliste in Einstellungen pflegbar (`beleg_blockliste`), Audit-Eintrag, Bulk-Löschung `POST /belege/bulk` für Altbestand.
- **#218 Rolle `steuerberater`:** neue Benutzerrolle mit Finanzdaten (Rechnungen, Banking, Berichte, DATEV, Klärungen) aber **ohne Beleg-/Dokumenteneinsicht** — Enum-Migration, eigene Allowlist in der Middleware, Rollenwahl in der Benutzerverwaltung mit Bereichsanzeige.

## [1.22.3] — 2026-11-24

### UX-Runde (Leas Feldtest)

- Anhänge mit eigenem Scrollfeld; Kunden-Suche im Neu-Rechnung-Dialog (Suchfeld statt langer Select-Liste); Produkt-Suche sichtbar umbenannt.
- Rechnungssummen offen/überfällig über der Liste.
- Mail-Vorschau im Vollbild (+ Esc); Compose-Editor größer + Vollbild + `overflow-hidden` gegen Überlappen der Button-Leiste.
- Anrede-Leerzeile automatisch + Plain-Text-Alternative mit Absatzstruktur (`htmlZuLesetext`).
- Speichern/Finalisieren IMMER oben rechts (InvoiceDetail + PurchaseOrderDetail).
- Lange Empfängernamen brechen um (`break-words`).

## [1.22.2] — 2026-11-24

### Behoben

- **LibreTranslate-Erreichbarkeit:** URL-Fallback-Kette (Einstellung → praxiswerk-translate → host.docker.internal → LAN-IP) mit Persistieren der funktionierenden Adresse — Compose-Netzwerk-Trennung abgefangen.

## [1.22.1] — 2026-11-20

### Neu

- **Übersetzen-Button** für nicht-deutsche Mails (Heuristik), via eigener LibreTranslate-Instanz (kein Text verlässt das Haus), Cache in der DB, Original ↔ Übersetzung mit Badge.
- **Split-Buttons** in MailDetail: Antworten-Dropdown (Allen/Weiterleiten), Drucken-Dropdown (Als Beleg, Export .eml).
- **Signatur-Fenster im Verfassen:** Konto + globale Signatur sehen, bearbeiten, einfügen — ohne in die Einstellungen zu müssen (neuer Endpunkt `signaturSpeichern`, Abwesenheit bleibt unberührt).

## [1.22.0] — 2026-11-20

### Neu

- **Mail-Suche komplett:** Empfänger + Anhang-Namen + HTML-Text; Operatoren `from:/to:/subject:/text:/has:attachment/is:unread/is:read/is:flagged/before:/after:`; Relevanzsortierung (Betreff > Adressen > Name > Text, dann Datum).
- **Signatur-Steuerung pro Konto:** `signatur_aktiv` (Toggle, auch globale aus) + `signatur_position` (unten/oben), Live-Vorschau, „Signatur entfernen"-Button. Agent-API liest/schreibt die neuen Felder.

## [1.21.13] — 2026-11-19

### Behoben & Neu (#94/#95)

- `einrechnung.xml` mit PDF-Fallback + neuer `einrechnung.datei`-Endpunkt.
- `PATCH /beleg/:id` lehnt leere Bodies mit 400 ab (kein ok:true ohne Änderung).
- Erweiterungen: `brutto/netto/ust` mit Konsistenz, `lieferantName`/`nummer` mit Duplikat-Schutz und GoBD-Guard (freigegeben/bezahlt → Gegenbeleg).
- `GET /belege` Filter `&ohneBetrag=1` und `&unkontiert=1` für Restlisten-Bereinigung.

## [1.21.12] — 2026-11-19

### Neu

- **Kanzlei-Cockpit** (`/kanzlei`): Mandanten-Stammdaten, Kontierungsübersicht (verwendete SKR-Konten mit Summen + CSV), DATEV-Export-Zentrale.
- **`export.stbPaketZip`:** komplettes Kanzlei-Paket als EINE ZIP Direkt-Download (Stapel + Belegbilder + EÜR/Debitoren/Kreditoren-PDFs).
- Unternehmen-Seite repariert: `settings.get` + `unternehmen.*` in der Kanzlei-Allowlist, echte Fehlermeldung statt Leertext, read-only, Geheimnisfelder für Kanzlei maskiert.

## [1.21.11] — 2026-11-18

### Behoben (Bus #195–#199)

- `GET /rechnung/:id` + `/entwuerfe` liefern `pdfNotiz` + `leistungsdatum`; `POST /rechnung-entwurf` akzeptiert `leistungsdatum` (Alias `behandlungszeitraum`), unbekannte Body-Felder = 400.
- Agent-Anhang: Inline → Post Manager → IMAP-On-Demand-Nachladen (gesendete DOCX und alte Bestände).
- Mail-Verschieben heilt lokale UID-Kollisionen (Zusammenführen statt HTTP 500).
- `POST /rechnung/:id/zahlung` cappt auf Restbetrag + Doppelbuchung-Schutz; neu `PATCH /rechnung/:id/zahlungsstand` zur expliziten Korrektur.

## [1.21.10] — 2026-11-18

### Behoben

- **Anhang-Inhalte kleiner Dateien (≤ 256 KB) werden inline gespeichert** (base64 in den Mail-Metadaten); On-Demand-Nachladen vom IMAP-Server für Bestands-Mails (persistiert). Kalender-Mails werden lesbar; .eml-Export enthält die Kalender-Datei.
- Leere HTML-Hüllen (nur `&nbsp;`) werden als leer erkannt → Hinweis statt weißer Fläche.

## [1.21.9] — 2026-11-16

### Neu

- Kalender-Mails: Content-Sniffing (`BEGIN:VCALENDAR`) in Anhängen; `text/calendar`-Teil wird bei leerem Body als `textPlain` gespeichert.
- **.eml-Export & Drag-out:** `postfach.eml` (MailComposer mit Anhängen), Button „Export .eml", Mail-Liste draggable mit Hover-Prefetch + DownloadURL (Chromium).

## [1.21.8] — 2026-11-08

### Behoben (Bus #193 + Alexanders Beobachtung)

- **Drop-Guard:** Datei-Drops außerhalb markierter Zonen lösen keine Browser-Navigation mehr aus (Entwurfs-Verlust beim Ziehen aus dem Explorer behoben).
- **Ungespeichert-Warnung** (beforeunload) im Mail-Verfassen.
- **Optimistic Locking:** `updated_at` auf Rechnungen/Bestellungen/Produkten — konkurrierende Updates (zweiter Tab/Fenster/Agent) werden als KONFLIKT-Dialog mit Auswahl (Server-Stand laden / mit meinem Stand überschreiben) abgefangen statt still zu überschreiben.

## [1.21.7] — 2026-11-07

### Neu (Datenverlust-Schutz)

- **Papierkorb für Mails UND Entwürfe:** weiches Löschen (`geloescht_am`), Wiederherstellen in der Sidebar, Aufbewahrung `papierkorb_tage` (Default 14) + Purge-Job (Boot + 6 h). Endgültig löschen nur bewusst im Papierkorb.
- **Versand-Belege:** gesendete Entwürfe bleiben als `status=gesendet` mit Inhalt + Anhängen erhalten (Öffnen nur als Kopie) — kein Datenverlust mehr, auch wenn die IMAP-Gesendet-Ablage scheitert.
- Ausgang-Fehler-Badge (rot bei offenen Versandfehlern).

## [1.21.6] — 2026-11-07

### Behoben

- **Hotfix Lockfile:** Sandbox-Mirror (`npm.mirrors.msh.team`) aus 21 `resolved`-URLs entfernt, `.npmrc` pinnt `registry.npmjs.org` — Server-Build (ENOTFOUND xlsx) repariert.

## [1.21.5] — 2026-11-05

### Neu

- **Gelöstes Mail-Fenster als echtes Browser-Fenster** (`/mail-fenster`, Tab wandert komplett, Rückkehr-Signal per localStorage, beforeunload-Schutz).
- **Anhang-Vorschau überall** (Verfassen/Empfangen/Gesendet): PDF/Bilder/Text direkt, **DOCX/XLSX/CSV per JS-Viewer** (docx-preview + SheetJS, komplett clientseitig).
- **Schließen-Dialog nur bei echten ungespeicherten Änderungen** (Dirty-Tracking gegen den zuletzt gespeicherten Zustand).
- **Editor:** Listen-Bullets sichtbar (Tailwind-Preflight-Fix), **Tab = echter Einzug** (Listen: Ein-/Ausrücken, Shift+Tab), volle Tastatur-Arbeit.
- **#191 Kalenderdatum Europe/Berlin:** `api/lib/datum.ts` (heuteBerlin/tageAddieren, DST-sicher); UTC-Sweep in 12 Routern + UI. „Sofort zahlbar" ⇒ rechnungsdatum === faelligkeitsdatum. PATCH `/rechnung-entwurf/:id` validiert `faellig >= rechnungsdatum`; POST akzeptiert beide Felder optional.
- **#182 Doku-Pflicht:** `docs/agent-api.md` = Vollreferenz (127 Endpunkte) + `scripts/pruefeDoku.mjs` als maschinelle Vollständigkeitswache.

## [1.21.4] — 2026-11-05

### Behoben (Bus #176/#177)

- **Kontostand-Reihenfolge:** Saldo-Auswahl `datum DESC, import_id DESC, id ASC` — bei Tagesgleichheit gewinnt der neueste Import, darin die niedrigste ID (Importe laufen „neueste zuerst").
- **SumUp-PDF-Parser gehärtet:** „-"-Platzhalter in Zahlenkolonnen (Auszahlungs-/Gebühren-/Kartenzahlungs-Zeilen); neue Diagnose `uebersprungeneZeilen` in beiden Import-Endpunkten.
- **Beleg-Teilzahlung:** `bezahlt_betrag` (Migration + Backfill), `POST /beleg/:id/zahlung`, `PATCH /beleg/:id` (Korrektur inkl. Auto-Aufhebung von bezahltAm), `GET /belege` mit `bezahltBetrag`/`offen`. Bank-Zuordnung bucht echte Transaktionsbeträge, Lösen reversiert sauber. UI: Teilzahlungs-Badge + Button.

## [1.21.3] — 2026-10-19

### Behoben & Neu (Bus #174/#175)

- **#174 Signatur WYSIWYG wirklich sichtbar:** Die Editor-Einfügung aus v1.20.5 blieb unsichtbar, weil der Editor sein `innerHTML` nur beim Mount setzt — jetzt erzwingt die Signatur-Einfügung einen Editor-Remount (Marker `<p data-signatur="1">`). Server-Regel sauber getrennt: UI-Entwürfe (quelle=mensch) bekommen **nie** serverseitig angehängt (manuell entfernt = gewollt); Agent-Entwürfe (quelle=agent) nur, wenn sie fehlt. Kein Doppeln mehr.
- **#175 Verfassen-Tab oben entfernt** — Verfassen läuft nur noch über den „Mail schreiben"-Button über den Postfächern in der Sidebar (aus #168).

## [1.21.2] — 2026-10-16

### Neu & Behoben (Bus #168–#172)

- **#172 Standard-Absenderkonto** (Einstellungen → E-Mail): getrennt vom E-Rechnungs-Empfangskonto — die Vorauswahl im Verfassen-Tab folgt jetzt der Einstellung (Fallback: bisheriges Verhalten). rechnung@ als Empfangskonto, info@ als Absender — sauber getrennt.
- **#170 Kontext-sensitiver Schließ-Dialog:** bei geöffnetem Entwurf fünf Optionen — Abbrechen / Entwurf speichern / **Änderung verwerfen** (schreibt den gespeicherten Stand zurück, Entwurf bleibt bestehen — Autosave-sicher) / Senden / **Löschen (endgültig)**. Bei neuen Mails unverändert. Agenten-Vorlagen (z. B. Avis) sind vor versehentlichem Löschen geschützt.
- **#169 `PATCH /mail-entwurf/:id`** — Entwurf-Felder per Merge korrigieren (empfaenger/cc/bcc/betreff/text/kontoId/anhaenge) — Agenten können Entwürfe anfassen, ohne UI-Korrekturen zu verlieren. (Betreff-Mojibake-Teil: IMAP-Ingest unschuldig — Codepoints-Nachmessung des Agenten bestätigt.)
- **#168 „Mail schreiben"-Button** prominent über den Postfächern in der Sidebar (nicht mehr nur als Tab oben).

## [1.21.1] — 2026-10-06

### Behoben

- **Mail-Kontextmenü schließt jetzt bei Klick außerhalb und per Escape** (Sammel-Fix aus der Praxis: bisher nur Menüpunkt-Auswahl schloss das Rechtsklick-Menü).

## [1.21.0] — 2026-10-06

### Neu (Feld-Polish: Engine-Fix + Proforma + Mail-UX ×7 — Bus #120/#123/#128)

**#120 Engine-Fix (geteilte Engine, auch PaWaWi-relevant):** Negative Rechnungspositionen (Anzahlungs-/Vorkassen-Abzug) werden nicht mehr still auf 0 geklemmt — `computeTotals` saldiert korrekt; die Floor-Klemme gilt nur in der Rabatt-Logik. Neue Engine-Tests (Negativzeilen, Gesamt-Negativ, Regression).

**#123 Proforma/Vorschuss (PaWaWi-Parität #110):**
- `POST /rechnung/:id/finalisieren` (Nummernkreis) und `POST /rechnung/:id/finalisieren {typ:"proforma"}` (finalisiert **ohne** Nummer, Status `proforma`, PDF als „Proforma-Rechnung")
- `POST /rechnung/:id/vorkasse-setzen` (abschlagBetrag = bezahlter Betrag) · `POST /rechnung/:id/in-rechnung-umwandeln` (Proforma → echte Rechnung mit Nummer)
- `PATCH /rechnung-entwurf/:id` (rechnungs-/faelligkeitsdatum korrigierbar, nur Entwürfe) · `typ:"proforma"` auch in `POST /rechnung-entwurf`
- `GET /rechnung/:id/pdf` gibt Proforma-PDFs aus (Präfix „Proforma-…", kein „Entwurf #")

**#128 Mail-UX ×7:**
1. **iCalendar-Terminmails** (Outlook-Einladung/Absage) werden geparst und als Termin-Karte gerendert — mit „In Kalender übernehmen" (iCal-Lib + parserseitiges Laden aus Text oder text/calendar-Anhang)
2. **Anhangsvorschau** vor Download (Overlay: PDF/Bild/Text inline, Download per Button)
3. **Suche-Hinweis** nennt den aktiven Begriff dynamisch + Suchfeld bekommt Fokus-Ring + Leeren-X
4. **Verfassen-Button** liegt jetzt links neben den Tabs als Ghost (nicht mehr mit „Senden" verwechselbar)
5. **Klappbare Ordner** je Postfach (Chevron, Betterbird-Standard)
6. **Bilderblocker:** externe Bilder blockiert mit Banner + „Bilder laden" + „immer von diesem Absender" (lokal gemerkt)
7. **Kontextmenü pro Mail** (Rechtsklick): Öffnen, Antworten, Weiterleiten, Gelesen/Ungelesen, Markierung, Verschieben in … (Ordnerliste), Löschen (Notfall)

## [1.20.5] — 2026-10-02

### Behoben & Neu (Mail-Sicherheit, Bus #104/#118/#119)

- **#119 Absender-Identität:** Die From/Envelope-Adresse ist jetzt die **Konto-Adresse** (smtpAbsender/Benutzer) — nicht mehr pauschal die Firmen-Adresse. Antworten landen im richtigen Postfach, SPF/DKIM/DMARC-Alignment stimmt kontobezogen. Firmen-SMTP-Pfad (Belege/Support) behält die Firmen-Adresse.
- **#118 Signatur pro Konto sichtbar & editierbar:** Die aktive Signatur (Konto neu/Antwort > global) wird beim Verfassen **in den Editor eingefügt** (editierbar, kein Doppeln; Konto-Wechsel ersetzt sie). Server hängt sie nur noch an, wenn sie im Text fehlt (Agent-Entwürfe). Felder/Agent-API existierten seit v1.20.0/1.20.1.
- **#104a Compose-Autosave:** alle 8 s nach Änderung wird der Entwurf still gesichert — kein Verfassen-Tab kann mehr spurlos verschwinden (der Rundumschutz gegen den Verlust vom 30.09.).
- **#104b Notfall-Löschordner:** „Löschen" an Mails (Detail-🗑 + Agent `POST /mail/:id/loeschen`) verschiebt in den Ordner **Notfall-Loeschung** (IMAP), Aufbewahrung konfigurierbar in Stunden (Default 24, Einstellungen → E-Mail), Bereinigung-Job alle 30 min löscht Überfällige endgültig. Deaktivierbar.

## [1.20.4] — 2026-09-27

### Behoben & Neu (Feldhärtung, Bus #94–#98)

- **#96 Ausgang-Härtung:** Exceptions aus `ladeSmtpKonto` (fehlende SMTP-Zugangsdaten) werden jetzt als `versand_fehler` sichtbar gespeichert statt unsichtbar zu versanden; fehlgeschlagene Entwürfe bekommen **Retry-Backoff** (Auto-Versuch in 15 min, max. 3 Versuche) statt für immer in der Queue zu hängen.
- **#98 UIDVALIDITY-Wache:** der Sync prüft je Ordner die IMAP-UIDVALIDITY — hat der Server die UIDs neu vergeben (Neuindizierung), wird der lokale Ordner-Cache invalidiert und sauber neu befüllt (keine UID-Kollisionen/`mail_eindeutig`-Fehler mehr beim Verschieben).
- **#94 Ordner-Verwaltung gehärtet:** Rename/Delete finden Ordner jetzt **tolerant gegen Trailing-Spaces** (Kasserver!), **mUTF-7-Umlaute** werden beim Lesen/Aktualisieren der Ordnerliste sauber dekodiert, Delete führt vorher **Expunge** aus (409 nach Move-Entleerung gelöst), und IMAP-Fehlermeldungen werden aus der Server-Antwort statt generisch durchgereicht.
- **#95 Agent-API Mail-Konten:** `GET /mail-konten` (ohne Secrets: SMTP-/Signatur-/Abwesenheits-Flags, letzterFehler), `GET`/`PUT /mail-konto/:id/signatur`, `POST /mail-konto/:id/smtp-test` (nodemailer verify — macht Defekte sofort sichtbar).

## [1.20.3] — 2026-09-25

### Behoben (Feld-Bugs #91–#93 aus dem Bus)

- **#91 Mail hängt ewig im Ausgang:** SMTP-Transporter hatten **keine Timeouts** — ein hängender Server blockierte den Eintrag endlos in „wird versendet". Jetzt: connectionTimeout 20 s / greeting 15 s / socket 60 s (Firmen- + Konto-SMTP) → Fehler landen sichtbar im Ausgang. Außerdem: Ausgang-Einträge sind jetzt **immer** bearbeitbar (Erneut senden / Bearbeiten → Entwürfe), nicht nur bei Fehlern.
- **#92 Tab-Schließen mit „Als Entwurf speichern" schloss nicht zuverlässig:** der Keep-alive-Umbau machte Objekt-Identität fragil — Tab-Aktionen (schließen/lösen/anbinden/aufräumen) laufen jetzt über den stabilen Schlüssel (`gleicherTab`), nicht mehr über Objekt-Referenzen.
- **#93 Mehrere Empfänger im Verfassen-Dialog:** Empfänger/CC/BCC sind jetzt **Chips** — Enter, Komma, Semikolon oder Tab trennen sauber; Backspace auf leerem Feld löscht den letzten Chip; Kontakt-Autocomplete bleibt (je Feld).

## [1.20.2] — 2026-09-24

### Neu (Runde 2 — Gegenprüfung mit PaWaWi)

- **Persistenter OCR-Text am Beleg** (`ocr_text`, PaWaWis `dokument.text`-Modell): wird beim Upload (Bulk-Upload, Mail→Beleg) einmal extrahiert und dauerhaft gespeichert — **durchsuchbar** (`GET /belege?q=` findet jetzt auch Inhalt im Belegtext), kein Re-OCR pro Anfrage. Neu: `GET /beleg/:id/text` (gespeichert ODER on-demand extrahiert + abgelegt).
- **Öffentliche URL** (Einstellungen → Design): Basis für absolute Links (ICS-Kalender-Abo, künftige Portal-Links) — die dynv6/LAN-IP-Falle ist damit auch bei uns gelöst (PaWaWi-Modell).

## [1.20.1] — 2026-09-24

### Neu (Agent-API, Bus #85)

- **`GET /unternehmen`** — Unternehmens-Stammdaten (Name, Adresse, USt-IdNr, Steuernummer, Handelsregister, EORI, Betriebsnummer, BG, IHK, Gläubiger-ID, Webseite).
- **`POST /unternehmen {feld: wert, …}`** — Merge-Update derselben Felder (Whitelist), schreib-auditiert in `agent_log`.

## [1.20.0] — 2026-09-20

### Neu (Editor-Upgrade + Mail-Pro + Einstellungen-Anker — research-gestützt: Gmail/Outlook/Apple Mail/Proton/Fastmail/Thunderbird + TipTap/Lexical/Squire)

**Rich-Text-Editor (schlank statt Toolbar-Flut):**
- **Markdown-Input-Rules:** `**fett**`, `*kursiv*`, `~~durch~~`, `` `code` `` beim Leerzeichen · `- ` Liste · `1. ` nummeriert · `> ` Zitatblock · `---`+Enter Linie — unsichtbar, null UI-Kosten (die Lücke, die kein Mainstream-Client hat)
- **Textbausteine per Kürzel + TAB** (Verwaltung in Einstellungen → E-Mail-Eingang): die größte Produktlücke aller Referenz-Clients
- **Typografische Autokorrektur** (`--`→—, `...`→…, `(c)`→©, `->`→→, `<<`/`>>`) — abschaltbar (Einstellungen → E-Mail)
- **Emoji-Picker** per `:`-Trigger mit Live-Suche
- **Smart Paste:** Einfügen aus Word/Web wird auf ein sicheres Subset normalisiert (Skripte/Font-Müll raus, Listen/Tabellen/Links bleiben)
- **Shortcut-Hilfe-Overlay** (Fragezeichen-Button in der Toolbar)

**Mail-Pro-Einstellungen (serverseitig, Gerät darf aus sein):**
- **Signaturen pro Konto** (getrennt für neue Mails vs. Antworten) — schlagen die globale Signatur
- **Abwesenheitsnotiz:** Zeitraum von–bis, „nur Kontakte"-Option, fest eingebautes Frequenz-Limit (1×/4 Tage je Absender), Newsletter/noreply/Listen werden nie beantwortet
- **Undo-Send** (Einstellungen: 5/10/20/30 s): Mail liegt im Ausgang, „Rückgängig" holt sie zurück — dieselbe Queue wie …
- **Senden-Später** („Später"-Button beim Verfassen, Zeitpunkt wählbar; läuft im Ausgang mit Datum)

**Einstellungen-Anker:** Jede Seite hat jetzt ihren Einstellungs-Button oben rechts, der direkt zur passenden Sektion springt (kurzes Aufleuchten): Mail→Mail-Konten, Banking→Bankkonten, Berichte→DATEV, Eingangsbelege→Kategorien, Rechnungen→Nummernkreise, Kontakte→Mail-Konten, Klärungsfälle→Benutzer & Rollen.

## [1.19.2] — 2026-09-20

### Neu (Agent-API)

- **`POST /rechnung/:id/gutschrift`** — Gutschrift als **Entwurf** aus einer finalisierten Rechnung, mit freien Positionen (`{positionen: [{bezeichnung, menge?, einzelpreis, ustSatz?}], grund?, pdfNotiz?}`). Totals serverseitig exakt gerechnet, Kunden-Snapshot von der Rechnung; der Mensch finalisiert in der UI (Nummernkreis + PDF automatisch). Teil- und Vollgutschriften, GoBD-sicher (kein Auto-Finalisieren durch den Agenten).
- **`GET /gutschriften`** — alle Gutschriften mit Rechnungsbezug, Status, Beträgen (Kundennamen pseudonymisiert).

## [1.19.1] — 2026-09-19

### Behoben

- **`/beleg/extrahieren` 500er auf Scans:** der OCR-Fallback (pdftoppm→tesseract) läuft jetzt komplett fehlersicher — jede Fehllage (defekte Datei, fehlendes Binary, OCR-Leerlauf) liefert sauber **422 mit Diagnose** statt 500. Zusätzlich `scanHinweis: true` im Response (auch < 150 Zeichen OCR-Ertrag).

### Neu

- **Bulk-Upload für Belege ohne Mail:** Drag-&-Drop-Zone auf der Eingangsrechnungen-Seite — mehrere PDFs/JPGs/PNGs auf einmal, jede Datei wird zur Eingangsrechnung mit **OCR-Auto-Extraktion** (Betrag/Datum/Lieferant/Nummer vorbefüllt, Duplikat-Schutz, Ergebnisliste pro Datei). Agent-Seite: `einrechnung.hochladen {dateiname, base64, mime}`.

## [1.19.0] — 2026-09-19

### Neu (Kanzlei-Arbeitsplatz + Eingangsseite & Mail-Härtung)

**Kanzlei-Arbeitsplatz**
- **Steuerberater-Login:** neue Rolle „kanzlei" (Benutzerverwaltung) — read-only auf Rechnungen, Eingangsbelege, Banking, Berichte, DATEV-Export (selbst ziehen) + Klärungen. Alles andere: 403. **Jeder lesende Zugriff wird GoBD-konform in `kanzlei_log` protokolliert.** Kanzlei landet nach dem Login direkt in den Berichten.
- **Klärungen am Beleg (Rückfragen-Workflow):** Rückfrage der Kanzlei direkt an der Eingangsrechnung (💬), Antwort des Mandanten, „geklärt" durch die Kanzlei — neue Seite **Klärungsfälle** für beide Seiten. E-Mail-Ping-Pong ade.
- **Beleg-Freigabe light:** Eingangsrechnungen bekommen `neu → geprüft → freigegeben` (Chips + Buttons); DATEV-Export optional „nur freigegebene Belege" (Checkbox, Hinweis auf ausgelassene). Agent: `POST /beleg/:id/freigabe`.

**Eingangsseite & Agenten-Painpoints**
- `DELETE /beleg/:id` (nur unbezahlte — Test-/Fehlerfassungen entfernbar; Gebuchtes bleibt GoBD-fest)
- `POST /posteingang/:id/status {neu|gebucht|abgelegt}` — Postmanager per API abhakbar
- **Fremdwährung:** `waehrung` + `betragBank` (EUR-Ist) am Beleg anlegbar
- **Gutschriften (Eingangsseite):** `typ: gutschrift` am Beleg; Kreditoren-Bericht verrechnet sie negativ in eigener Sektion
- **Kategorien-Top-up** idempotent: Rechts-/Notarkosten, Steuerberater, Software & KI-Abos, Fortbildung, Fahrzeug & Leasing, Intercompany/Gesellschafterverrechnung (SKR03/04)
- **Mail → Beleg mit Auto-Extraktion:** Betrag/Datum/Lieferant/Nummer werden per OCR vorbefüllt (Konfidenz-Schwellen, Hinweis im Beleg)

**Mail-Härtung**
- **Doppelversand-Schutz:** identische Mail (Empfänger + Betreff, erfolgreich versendet < 120 s) wird zentral in `versendeMail` blockiert
- Fix: `GET /mail/:id` (kurz=1) 500er auf Alt-Installationen — fehlende Spalte `mail_mails.markiert` wird per Migration nachgezogen
- **scanHinweis** im Anhang-Text-Endpunkt: < 150 Zeichen OCR-Ertrag → manueller Blick empfohlen

Hinweis: `POST /rechnung/:id/zahlung` akzeptiert `datum` (JJJJ-MM-TT) — korrekt seit v1.16.x (Feed bezog sich auf älteren Stand).

## [1.18.0] — 2026-09-19

### Neu (Kanzlei-Release + Ausgang-Zwischenpforte + Ordner-Verwaltung)

- **DATEV XML-Schnittstelle (Belegtransfer-Format):** Das Beleg-ZIP enthält jetzt die **document.xml** (Verwaltungsdatendatei nach Spezifikation), und der Buchungsstapel trägt in der Spalte Beleglink die **BEDI-GUID** je Beleg — DATEV ReWe und Unternehmen online verknüpfen Buchung und Beleg nach dem Upload per kostenlosem **DATEV-Belegtransfer** automatisch (Importreihenfolge egal). Kein Partnerprogramm nötig.
- **Monatspaket für die Kanzlei:** ein Klick in der Berichtszentrale erzeugt einen **Mail-Entwurf** mit DATEV-Stapel (CSV), Beleg-ZIP (inkl. document.xml), EÜR + Offene-Posten-Listen (PDF) — adressiert an die neue Einstellung **Kanzlei-Adresse** (Einstellungen → DATEV). Auch als Agent-Endpunkt `POST /stb-paket` (liefert den Anhang-Satz + Kanzlei-Adresse).
- **Ausgang-Zwischenpforte:** „Senden" legt den Entwurf sofort in den neuen **Ausgang** (Seitenleiste) — kein Doppelklick, kein Verlust: läuft der Versand (bei großen Anhängen/langsamer Leitung), zeigt der Ausgang „wird versendet"; schlägt er fehl, bleibt die Mail dort **mit Fehlertext**, „Erneut senden" oder „→ Entwürfe". Erst nach erfolgreichem Versand verschwindet sie (Gesendet-Ablage wie gehabt).
- **Ordner-Verwaltung im UI:** Rechtsklick auf ein Postfach → **„Neuer Ordner …"** (Unterordner mit `INBOX/…`); Rechtsklick auf einen Ordner → **„Ordner umbenennen"** (hängt lokale Mails um) / **„Ordner löschen"** (System-Ordner geschützt). Der Agent hatte diese Fähigkeit bereits per API — jetzt auch der Mensch.

## [1.17.7] — 2026-09-18

### Neu

- **DATEV-Belegbilder:** Der Buchungsstapel bringt jetzt ein **Beleg-ZIP** mit — Rechnungs-PDFs (GoBD) + Eingangsbelege aus dem Archiv, benannt nach Belegfeld 1 und im Stapel über Beleginfo-Spalten referenziert. Kanzleien ordnen Belege damit automatisch zu (DATEV-/Addison-/Agenda-tauglich). Neuer ZIP-Schreiber (STORE, eigen getestet).
- **DATEV-Export umgezogen:** aus den Einstellungen in die **Berichtszentrale** (Karte „Steuerberater-Übergabe" oben). Die Konfiguration (Berater-/Mandantennummer, Kontenrahmen, Startnummern) bleibt in den Einstellungen.
- **Agent-API `/datev-export`** liefert jetzt zusätzlich `belegeZipBase64`, `belegeDateiname`, `anzahlBelege`.
- **Agent-API `/berichte/:id?format=`**: Berichte jetzt als **JSON, CSV oder PDF** abrufbar — damit ist der StB-Workflow komplett: Bericht als PDF/CSV ziehen → per `POST /mail/entwurf` (Anhänge) als Entwurf für die individuelle Kanzlei-Zustellung vorbereiten.

## [1.17.6] — 2026-09-18

### Behoben

- **Hotfix: DB-Image auf `mysql:8.4` (LTS) gehoben.** Instanzen, deren Daten-Volume bereits auf MySQL 8.4 aktualisiert wurde (z. B. nach Wartung/Recovery), starteten mit dem 8.0-Image nicht mehr (Downgrade-Sperre „Cannot downgrade from 80411"). Hinweis: MySQL 8.4 aktualisiert ältere 8.0-Volumes beim ersten Start automatisch (unterstützter Einweg-Upgrade); 8.4 ist die LTS-Serie.

## [1.17.5] — 2026-09-18

### Neu (Berichtszentrale — Konkurrenz-Parität im Berichtswesen)

Neue Seite **Berichte** (Navigation oben): 12 Berichte aus den eigenen Daten, Zeitraum-Presets (Monat/Quartal/Jahr/frei), jeder Bericht als **CSV + PDF** (generische PDF-Engine im Markendesign). Recherche-Basis: Lexware, sevDesk, FastBill, Accountable, Buchhaltungsbutler, Kontist, Agicap, Qonto, Finom, SumUp.

- **EÜR** (Zuflussprinzip, Kategorien, Netto/Brutto ehrlich getrennt)
- **Steuer-Rücklage & USt-Prognose** (Kontist-Style: USt-Zahllast + Ertragsteuer-Satz wählbar vs. Kontostand)
- **ZM-Arbeitsliste** (EU-Umsätze mit USt-IdNr.-Prüfung)
- **Offene Posten Debitoren** (Aging-Staffeln) **+ Kreditoren**
- **Zahlungsverhalten** (Ø Zahlungsdauer, Verspätungen, offene Beträge je Kunde)
- **Kontenblatt** (laufender Saldo, Konto wählbar)
- **Liquiditäts-Vorschau 90 Tage** (Saldo + offene Posten als Basis-Projektion; Engpass-Markierung)
- **SumUp-Gebühren** (Brutto/Gebühr/Netto, effektiver Satz je Monat)
- **Fehlende Belege** (Bankausgaben ohne Beleg + Belege ohne Zahlung)
- **Ausgaben nach Kategorie** (mit SKR-Konto = einfache BWA) **+ Umsatz nach Kunde**
- **Agent-API:** `GET /berichte/katalog`, `GET /berichte/:id?von=&bis=&kontoId=&satz=` (Kundennamen pseudonymisiert)

## [1.17.4] — 2026-09-18

### Neu (Stempel-Release — Instanz-Sicherheit)

- **Produkt-Stempel (PraxiOS-Instanz-Pass):** `praxios-produkt.json` im Paket (produkt/hersteller), Docker-`LABEL org.praxios.*` im Image, Boot-Log `[stempel] PraxiOS ReWaWi … produkt=rewawi v…` — Pakete, Images, Container und Logs sind jetzt eindeutig einem Produkt zuzuordnen. Grundlage für den Hub-Produkt-Wächter (nie wieder ReWaWi auf PaWaWi-Instanzen).
- **Compose ohne festen Projektnamen:** das ausgelieferte `docker-compose.yml` setzt kein fixes `name:`-Feld mehr — der Projektname entsteht aus dem Ordnernamen. Zwei Checkouts kämpfen damit nicht mehr um dieselben Container/dasselbe DB-Volume.

## [1.17.3] — 2026-09-17

### Neu

- **Adress-Interaktion:** Klick auf Absender/Empfänger in Mails öffnet Aktionsmenü — „Mail schreiben", „Kontakt anzeigen/erstellen" (Kartei-Abgleich live), „Adresse kopieren" (mit HTTP-sicherem Fallback).
- **Support-Button global:** fester Platz in der Seitenleiste über „Abmelden" — von überall erreichbar.
- **Agent: Postfach-Ordner verwalten** — `POST /mail-ordner/erstellen|umbenennen|loeschen` (Unterordner via `INBOX/Name`; System-Ordner geschützt; Umbenennen hängt lokale Mails um).

### Behoben

- **Gesendet-Anzeige ohne Absender:** lokale Gesendet-Zeilen tragen jetzt Absender-Name/-Adresse (Empfänger sahen ihn immer — nur unsere Anzeige nicht).
- **Anhänge gesendeter Mails** sind anklickbar/herunterladbar (Inhalt direkt im Anhang-Meta, Post Manager bleibt sauber) — auch für `/mail/:id/anhang/:index(/text)` der Agent-API.
- **„Löschen" verwirft Entwürfe jetzt wirklich** (DB + Seitenleiste), nicht nur den Tab — der „untote" Erst-Entwurf ist damit löschbar.
- **Absatz-Darstellung:** Plain-Text wird beim Senden in saubere <p>-Absätze gewandelt, htmlZuText ist absatz-sicher, Tabs werden in der Anzeige zu 4 Leerzeichen — kein „verschobenes" Layout mehr.

## [1.17.2] — 2026-09-16

### Behoben

- **Textverlust zwischen Verfassen-Tabs:** Tabs sind jetzt keep-alive (alle gemountet, nur versteckt) — Copy & Paste zwischen Entwürfen verliert nichts mehr.
- **„Entwurf aktualisieren" setzte Inhalt zurück:** Speichern invalidiert die Entwürfe-Liste sofort; der Tab bleibt offen; neue Button-Logik: Zurücksetzen / Entwurf speichern / Senden.
- **Gesendet-Ordner blieb leer:** Gesendete Mails werden jetzt per IMAP in den Gesendet-Ordner des Kontos gelegt und sind sofort sichtbar.
- **Senden ohne sichtbare Reaktion:** Nach dem Senden wird der Entwurf verworfen, Listen aktualisiert, Tab geschlossen; Fehler erscheinen prominent.
- **Ausklappen-Sackgasse:** Konsistenz-Wache + „← Liste"-Button in der Vollansicht; erneutes Öffnen eines gelösten Tabs dockt wieder an.

### Neu

- **Agent: `POST /mail-entwurf/:id/senden`** — Entwurf direkt senden (Freigabelisten-Gate), danach Gesendet-Ablage + Entwurf weg.
- Verfassen-Kopf als kompakte 5-Zeilen-Pillen (Von / Empfänger / CC / BCC / Betreff); Mail-Höhe nutzt den Viewport voll.

## [1.17.1] — 2026-09-16

### Neu (Mail-Office-Runde)

- **Rich-Text-Editor komplett überarbeitet:** Werkzeugleiste bleibt fest (scrollt nie mit), **Schriftgröße in 1px-Schritten (8–32)**, Aktiv-Zustände aller Format-Buttons folgen der Markierung (fett/kursiv/unterstrichen/durchgestrichen/Listen/Ausrichtung), **Rückgängig/Wiederholen**, Durchstreichen, Text- **und** Markierfarbe (freier Farbwähler), Blocksatz, Einzüge, Zitatblock, horizontale Linie, Links einfügen/entfernen.
- **Bubble-Menü:** Text mit der Maus markieren → Mini-Toolbar (F/K/U/S, Größe, Farbe) erscheint am Maus-Ende, verschwindet bei Klick daneben.
- **Rechtschreibprüfung** im Editor aktiviert (Browser-Prüfung, Deutsch).
- **Mails drucken / als PDF speichern:** neuer Button in der Mail-Ansicht — druckfertige Ansicht (Betreff, Von/An/Datum, Inhalt), im Druckdialog „Als PDF" wählbar.
- **Tabs als Fenster lösen & wieder anbinden:** Pin-Symbol am Tab → schwebendes, verschiebbares Fenster (Mail + Verfassen), per Klick wieder angedockt.
- **Verfassen kompakter & größer:** Kopfblock (Von/An/CC/BCC/Betreff) gestrafft, Editor füllt den freien Platz, **Drag & Drop von Anhängen jetzt überall im Verfassen-Fenster**.
- **Postfächer umsortierbar** (Drag & Drop in der Seitenleiste, pro Gerät gespeichert) und **Ordner-Favoriten per Rechtsklick** — Favoriten erscheinen als Schnellzugriff über den Postfächern.

## [1.17.0] — 2026-09-16

### Neu (Agent-API Ausbau: „KI macht vor, Mensch sendet ab")

- **Mail-Entwürfe per API:** `POST /mail/entwurf` (mit Anhängen), `GET /mail-entwuerfe`, `DELETE /mail-entwurf/:id`, `POST /mail/:id/als-entwurf` (Antwort/Weiterleitung inkl. Anhang-Übernahme). Entwürfe erscheinen in der UI-Seitenleiste (KI-Badge), prüfbar und per Klick sendbar — kein „vollautomatik" nötig.
- **Kunden-Zuordnung ohne Klartext:** `GET /kunde/nach-email/:email`, `GET /kunde/nach-name/:name` (fuzzy, 5 Kandidaten), `GET /kunde/:id/rechnungen` (alle, mit bezahlt/offen), `GET /rechnungen?q=&von=&bis=&status=`.
- **`GET /rechnung/:id/pdf`** — das GoBD-PDF als base64.
- **Bankbuchungen-Suche:** `GET /bankbuchungen` mit `q` (Name/Zweck), `von`/`bis`, `betragMin/Max`, `kontoId`.
- **Beleg-Extraktion:** `POST /beleg/extrahieren {base64, mime}` — OCR + regelbasierte Felder (Lieferant, Datum, Brutto, MwSt, Nummer, IBAN) mit Konfidenz je Feld.
- **Mail-Status:** `POST /mail/:id/gelesen`, `/markierung`, `/verschieben` (echter IMAP-Move).
- **Gezielter Sync:** `POST /mails/sync {kontoId?, ordner?}`.
- **Granulare Autonomie:** Token-Feld `freigabeEmpfaenger` (Adressen/@domains) erlaubt Direktversand an Routine-Empfänger auch in Stufe „vorschlag"; `GET /versand-log`.
- **Audit-Log lesbar:** `GET /audit-log?von=&bis=&aktion=`.
- **Idempotenz-Keys:** Header `Idempotenz-Key` bei POSTs — Retry-sicher.
- **Webhooks:** `POST/GET/DELETE /webhooks` für `mail.neu` + `bankbuchung.neu`.
- **Termine:** `serie` (wöchentlich/14-tägig/monatlich, 12 Vorkommen materialisiert), `erinnereAm` (ICS-VALARM), `kundenId`-Filter.
- **Aufgaben:** `faelligAm`, `prioritaet`, `referenz {art,id}` — echte Wiedervorlage.
- **`GET /uebersicht/heute`** — Morgen-Briefing in einem Call.

### Behoben

- **Bank-Maskierung:** unbekannte Gegenstellen jetzt mit Hash-Suffix (`Musterha…a1b2`) statt alle gleich abgeschnitten — unterscheidbar, weiterhin maskiert.
- **CSV-Umlaute:** `csvBase64` wird serverseitig als UTF-8/Windows-1252 dekodiert.
- **`/kontostand`:** zusätzlich explizites `bankAccountId`-Feld.

## [1.16.6] — 2026-09-16

### Behoben

- **Kritisch — Mail-Backfill:** der Ordner-Sync holte bei jedem Lauf nur die 50 NEUESTEN Mails (Fenster bewegte sich nie rückwärts; ältere Monate fehlten). Jetzt Wasserzeichen-Backfill (min/max UID je Konto+Ordner): lückenlos bis zum Ordneranfang.
- **OCR-Fallback:** Scan-PDFs ohne Textebene laufen jetzt automatisch durch pdftoppm→tesseract (deu+eng).
- **`GET /zahlungsziele` HTTP 500** (fehlender `or`-Import; betraf auch Kalender-Quelleinträge).
- **Mails ohne Datum:** Envelope-Fallback beim Sync + `POST /mails/datum-heilen` für Bestand.

### Neu

- `GET /mails`: `offset`, `von`/`bis`, `nurMitAnhang` · `GET /mail-ordner` · `GET /mail/:id?kurz=1` · `POST /mails/sync` · `POST /mails/datum-heilen` · `GET /termine?mailId=`.

## [1.15.1] — 2026-09-14

### Neu

- **Office-Dreispaltenlayout (Outlook-Stil):** Postfaecher links, Liste
  mittig (Outlook-Zeilen: Absender fett, Betreff darunter, Anhang-Icon),
  **Lesefenster rechts** beim Anklicken — Vorschau ohne Tab-Wechsel, mit
  „In Tab ausklappen" (ExternalLink) und Schliessen-X. Tab-System bleibt
  fuer ausgeklappte Mails.
- **Alle Faecher synchronisieren:** Beim ersten Sync entdeckt der
  IMAP-Dienst alle Ordner des Kontos automatisch (`ordner_liste`) und ruft
  sie fortan alle ab — Gesendet, Archive & Co. erscheinen als Ordner in
  der Seitenleiste, auch leere.
- **Regeln-Verwaltung in der Seitenleiste:** Auto-Routing-Regeln anlegen
  (Muster, Absender/Betreff, Typ, Kategorie), umschalten und loeschen —
  direkt im Mail-Postfach.
- **Agent: `GET /rechnung/:id/zahlungen`** — zeigt jede zugeordnete
  Bankbuchung je Rechnung, inkl. `differenzManuell` (Betrag wurde manuell
  ohne Bankzuordnung gebucht) — macht Doppel-/Fehl-Zuordnungen sofort
  sichtbar.

## [1.15.0] — 2026-09-14

### Neu (Mail-Komplett)

- **Verfassen & Antworten:** E-Mail-Dialog im Postfach (mehrere Empfaenger,
  CC, Anhaenge, Threading via In-Reply-To). Antworten-Button mit Zitat.
  Versand ueber das Firmen-SMTP-Konto.
- **Signaturen:** in Einstellungen → E-Mail hinterlegbar, wird automatisch
  angehaengt (Vorschau im Dialog).
- **Tab-System im Postfach:** Liste bleibt Tab 1, jede geoeffnete Mail ein
  eigener Tab (schliessbar) — mehrere Mails parallel offen.
- **Mail→Beleg-Button:** Mail oder einzelner Anhang per Klick als
  Eingangsbeleg (Duplikat-geschuetzt, Betrag nachtragen-Hinweis).
- **Kontakte-Autocomplete + Entwuerfe:** Empfaenger-Vorschlaege aus Kunden
  und bisheriger Korrespondenz; Entwuerfe speichern/laden/loeschen.
- **Auto-Routing-Regeln:** Absender-/Betreff-Muster → Beleg-Typ (rechnung/
  sonstiges) + Kategorie beim IMAP-Import (CRUD im Postfach-Router).
- **Agent-Mail-API:** GET /mails (Suche/Filter, pseudonymisiert),
  GET /mail/:id, GET /mail/:id/anhang/:index, POST /mail/versenden
  (Vollautomatik-Gate), POST /mail/:id/als-beleg.

## [1.14.0] — 2026-09-14

### Neu

- **Mail-Postfach (vollstaendig):** Empfangene Mails werden jetzt in der DB
  abgelegt (`mail_mails`, idempotent je Konto/Ordner/UID). Neue Seite
  **Mail** in der Sidebar: Postfaecher mit Ordnern + Ungelesen-Zaehlern,
  Sync-Button je Konto, Liste (40/Seite, Ungelesen-Filter, Pagination),
  **Volltext-Suche** (Betreff/Absender/Inhalt), Detailansicht
  (HTML sandboxed im iframe, Text-Alternative), Anhaenge mit Download
  aus dem Post Manager (PDF/JPG/PNG, wie bisher dort verarbeitet).
- IMAP-Dienst legt Mails vor der Anhang-Verarbeitung ab und verknuepft
  Anhang-Metadaten mit dem Post-Manager-Eintrag.
- Gelesen/Markiert-Status lokal (Server-Flags bleiben unberuehrt, wie
  bisher; nur Beleg-Importe markieren auf dem Server gelesen).

## [1.13.3] — 2026-09-14

### Neu (Agent-API: Rest der Wunschliste)

- **Buchung bearbeiten:** `PUT /bankbuchung/:id` (name/zweck/bemerkung).
- **Buchung splitten:** `POST /bankbuchung/:id/split` — Teile muessen die
  Summe exakt decken; Original bleibt ignoriert archiviert, Teile einzeln
  zuordbar/kategorisierbar (das lange geplante Splitting).
- **Beleg-Upload nachtraeglich:** `POST /beleg/:id/upload`.
- **Zahlung registrieren:** `POST /rechnung/:id/zahlung` (Betrag optional,
  Standard: Restbetrag; Datum optional).
- **Stornieren (GoBD):** `POST /rechnung/:id/stornieren` — erzeugt die
  Gutschrift und setzt die Rechnung auf storniert (nie Löschung).
- **Kunden:** `GET /kunde/:id` (Pseudonym-Modus beachtet) + `PUT /kunde/:id`.
- **Statistik/UStVA:** `GET /statistik/ausgaben` (Monat + Kategorie) und
  `GET /ustva?monat=` (Hilfsblatt-Werte).
- **Mahnung loeschen:** `DELETE /mahnung/:id`.
- **Aliase:** `/bankbuchungen/import`, `/eingangsrechnung`,
  `/eingangsrechnungen`, `GET /export/datev` — Agent kann in seinen
  Pfaden denken.

## [1.13.2] — 2026-09-14

### Neu (Agent-API: Banking-Cleanup)

- **Loeschen:** `DELETE /bankbuchung/:id` und Massen-Endpunkt
  `POST /bankbuchungen/loeschen` — jeweils nur nicht zugeordnete Buchungen
  (GoBD, Zugeordnete bleiben mit Hinweis).
- **Status:** `POST /bankbuchung/:id/status` (offen/ignoriert).
- **Import per API:** `POST /bankimport` — CSV (alle drei erkannten
  Formate: generisch, SumUp-Vollexport, Transaktionsbericht) ODER PDF
  (SumUp-Kontoauszug, Textebene) mit Duplikat-Schutz + Auto-Match-Vorschau,
  exakt die produktionserprobte Logik der UI.
- **Import-Historie:** `GET /bankimporte` (inkl. Vorlage/Zeilen/Duplikate)
  und `DELETE /bankimport/:id` (Batch mit Rueckfrage: verweigert sobald
  Zahlungen verbucht sind).

## [1.13.1] — 2026-09-14

### Neu (DSGVO-Pseudonymisierung der Agent-API)

- **Synonyme fuer Kunden & Lieferanten:** `K-0001`-Format, automatisch bei
  Anlage vergeben, Backfill per Migration fuer Bestand. Die Agent-API
  liefert standardmaessig Synonyme statt Klarnamen — in Rechnungen,
  Entwuerfen, Mahnungen, Belegen und Kundenlisten.
- **Bank-Gegenstellen:** werden gegen Stammdaten aufgeloest (bekannt →
  Synonym) oder maskiert (unbekannt → „Name …"), inkl.
  Zahlungsabgleich-Vorschlaegen.
- **Kundenliste im Pseudonym-Modus:** nur ID + Synonym + Ort (Stadt-Ebene)
  + Land; E-Mail maskiert auf Domain.
- **Toggle in Einstellungen → Agent-API:** „Pseudonymisierung (DSGVO)"
  (Standard: an). Klarnamen bleiben vollstaendig im System (GoBD).

## [1.13.0] — 2026-09-14

### Neu (Belegkette fuer den Agenten)

- **Beleg per API anlegen:** `POST /beleg` — Lieferant, Datum, brutto
  (netto/USt werden berechnet), Kategorie (Konto wird vorgeschlagen),
  optionale Beleg-Datei (PDF/JPG als base64, GoBD-Archiv in der DB),
  optionale **Bank-Verknuepfung** (bankbuchungId → Beleg wird als bezahlt
  markiert und verknuepft, produktionserprobte Logik).
- `GET /belege` (letzte 200 mit Kategorie/Bezahlt-Status) und
  `GET /beleg/:id/datei` (Dokument als base64 + MIME).
- `GET /bankbuchungen` liefert jetzt `kategorieId`, `kategorieName` und
  `eingangsbelegId` mit — der Agent sieht, was schon kontiert/belegt ist.
- Damit zaehlen Agenten-Belege als Eingangsrechnungen auch in Statistik,
  Liquiditaet (Ausgaben) und DATEV-Export (Konto aus Kategorie).

## [1.12.2] — 2026-09-14

### Neu (Agent-API: Kontierung + DATEV, Bus #31)

- **Bankbuchungen kategorisieren:** `POST /bankbuchung/:id/kategorie` und
  Massen-Endpunkt `POST /bankbuchungen/kategorisieren`. Neue Spalte
  `bank_transaktionen.kategorie_id`.
- **Kategorien per API verwalten:** GET/POST/PATCH/DELETE `/kategorie(n)`
  (mit Konto, USt-Satz, Typ einnahme/ausgabe — neue Spalte kategorien.typ).
- **Regel-Engine:** `bank_regeln` (Muster auf name/zweck, Regex oder
  A|B|C-Text, Prioritaet) + `POST /bankbuchungen/auto-kategorisieren`
  (unkategorisierte Buchungen, erste Regel gewinnt).
- **DATEV-Export per API:** `POST /datev-export {von,bis}` — derselbe
  Buchungsstapel wie die UI, jetzt als geteilter Helfer; Response als
  Base64-CSV. **Neu darin:** kategorisierte Bank-Buchungen ohne Belegbezug
  werden als Buchungszeilen exportiert (Soll Kategorie-Konto an Bank-Konto,
  einstellbar via Einstellungen bank_konto, Default 1200).

## [1.12.1] — 2026-09-14

### Fehlerbehebungen (Agent-API, Bus #30)

- **rechnung-entwurf blockierte Agenten:** Bei nicht parsebarem Body (z. B.
  Windows-curl mit einfachen Anfuehrungszeichen um das JSON) wurde der
  Stream still verbraucht und der Handler fiel mit „Kunde nicht gefunden"
  aus — obwohl das eigentliche Problem der Body war. Jetzt: toleranter
  Body-Reader (JSON → Form → Rohtext mit Quote-Entkleidung), leerer Body
  gibt 400 mit Hinweis, Nicht-Fund echot die empfangenen Felder zurueck.
- **items als JSON-String:** Form-Data kann Arrays nicht verschachteln —
  `items: "[{...}]"` wird jetzt als JSON-String akzeptiert.
- Kunde auch per `id` (nicht nur `kundenId`) auffindbar.

## [1.12.0] — 2026-09-14

### Neu

- **Modul-Konfiguration (Feature-Flags):** Instanzen schalten Module per
  Klick ein/aus — **Zeiterfassung, Banking, Post Manager, Lager** (weitere
  folgen). Sidebar blendet deaktivierte Module aus, ein tRPC-Gate
  (`/api/trpc/*`) antwortet deaktivierten Router-Praefixen mit 403 +
  Hinweistext. Deaktivieren loescht keine Daten; Wiederaktivieren stellt
  alles wieder her. Einstellungen → Module.
- Grundstein fuer die Modul-Roadmap: Neue Features kommen künftig per
  Update ins Release (signiert, getestet) — kein Runtime-Plugin-Loader
  (GoBD/Integritaet).

## [1.11.3] — 2026-09-13

### Fehlerbehebungen (Agent-API Robustheit)

- **Body-Parsing tolerant:** POST-Endpunkte akzeptieren jetzt JSON
  (`application/json`) UND Formular-Daten (`x-www-form-urlencoded`) —
  Agenten-Clients mit form-encoded Bodies schlagen nicht mehr fehl.
- **Zuordnen per Nummer:** `POST /bankbuchung/:id/zuordnen` akzeptiert
  neben `rechnungId` auch `nummer` (z. B. „2026-017") — Agenten denken in
  Rechnungsnummern, nicht in internen IDs. Klare 404 mit Hinweistext bei
  Nicht-Funden.
- Fehlerantworten traegen jetzt `ok: false` (einheitlich mit Erfolgen).

## [1.11.2] — 2026-09-13

### Neu (Agent-API: Maximum)

- **Zahlungsabgleich schreiben:** `POST /bankbuchung/:id/zuordnen` verknuepft
  eine Buchung mit Ausgangsrechnung (`rechnungId`) oder Eingangsbeleg
  (`eingangsrechnungId`) — inkl. Teilzahlungen, Zahlungsstatus-Update auf
  dem Beleg, Bidirektionalitaet. Nutzt exakt die produktionserprobte Logik
  der UI (`zuordneIntern`), keine Parallel-Implementierung.
- **Aufloesen mit Reversal:** `POST /bankbuchung/:id/loesen` nimmt die
  Zuordnung sauber zurueck (Zahlung auf dem Beleg wird storniert, Buchung
  wieder offen). Der Agent kann eigene Fehler selbst korrigieren.
- Beides auditiert (`agent_log`). Verfuegbar in beiden Autonomie-Stufen:
  interne Buchhaltung mit Umkehrung; der Versand nach aussen bleibt
  weiterhin hinter „vollautomatik" gesperrt.

## [1.11.1] — 2026-09-13

### Neu (Agent-API Erweiterung)

- **Banking fuer den Agenten:** `GET /bankbuchungen?tage=X`,
  `GET /bankbuchung/:id`, `GET /kontostand` (je Konto: saldoNach oder
  Summe), `GET /zahlungsabgleich` (offene Buchungen mit Auto-Match-
  Vorschlag, gleiche Logik wie die UI).
- **Stammdaten fuer den Agenten:** `GET /kunden`, `GET /leistungskatalog`
  (aktive Produkte mit Preisen/USt), `GET /rechnung/:id` (mit Positionen).
- **Schreiben:** `POST /mahnung` (Stufe 1-3 anlegen — Versand bleibt beim
  Menschen) und `DELETE /entwurf/:id` (nur Entwuerfe, GoBD-sicher, mit
  Audit-Eintrag).

## [1.11.0] — 2026-09-12

### Neu

- **Agent-API (Kimi Claw):** REST-Endpunkte unter `/api/agent/*` mit
  Bearer-Token (Klartext nur einmalig bei der Anlage sichtbar, sha256 in
  `agent_tokens`). Lesen: offene/ueberfaellige Rechnungen, Entwuerfe,
  Kunden ohne Rechnung seit X Tagen, Mahnungen, Import-Status. Schreiben:
  Aufgabenliste (anlegen/erledigt, Quelle wird mitprotokolliert),
  Kunden-Quick-Add, Rechnungs-Entwurf (Kunde per ID oder Fuzzy-Name,
  Positionen mit USt-Satz, Summen konsistent).
- **Autonomie-Stufen:** `vorschlag` (Standard: Lesen + Entwuerfe) und
  `vollautomatik` (zusaetzlich Beleg-Versand per E-Mail). Umstellbar in
  Einstellungen → Agent-API — Versand unter „vorschlag" ist serverseitig
  gesperrt (403 mit Hinweis).
- **Agent-Audit:** Jede Schreib-Aktion landet in `agent_log`, sichtbar in
  den Einstellungen inkl. Token-Verwaltung, Stufe, Endpunkt-Doku.
- Settings-Sektion „Agent-API (Kimi Claw)": Token erstellen/deaktivieren,
  Stufe waehlen, curl-Doku fuer die Claw-Konfiguration.

## [1.10.2] — 2026-09-12

### Fehlerbehebungen (Banking)

- **Duplikate beim Mehrformat-Import ausgeschlossen:** Neue Spalte
  `quell_id` speichert die Anbieter-Transaktions-ID; die Dedup prueft sie
  format- UND kontoübergreifend (CSV-Vollexport, schlanker
  Transaktionsbericht und Kontoauszug-PDF tragen dieselbe ID).
- **Neues SumUp-CSV-Format erkannt:** der schlanke Transaktionsbericht
  (5 Spalten, ISO-Datum, vorzeichenbehafteter Betrag) hat jetzt einen
  dedizierten Parser inkl. Transaktions-ID — landet nicht mehr im
  generischen Mapping (das die ID verlor und so Duplikate erzeugte).

### Neu

- **Duplikat-Pruefung (Banking):** Button „Duplikate" gruppiert Buchungen
  mit gleichem Datum+Betrag, empfiehlt Behalten/Löschen und loescht nur
  nicht zugeordnete Eintraege (GoBD-sicher).

## [1.10.1] — 2026-09-11

### Fehlerbehebungen

- **Login über direkte IP/WireGuard funktioniert:** Das Session-Cookie koppelte
  `secure` an localhost statt an TLS. Über `http://192.168.x.x` verwarf der
  Browser das Cookie ohne Fehlermeldung — Login-Loop. Jetzt: `secure` folgt
  `x-forwarded-proto` (Caddy schickt https), direkter Zugriff bekommt
  `secure=false` + SameSite=Lax. Verhalten hinter Caddy unverändert.
  (Fix aus Dr.PaWaWi v1.9.5 portiert, Bus #21 — dynv6-Flaute abgefedert.)

## [1.10.0] — 2026-09-11

### Neu

- **Hub-Fernverwaltung (Pull-Modell, Auftrag Bus #18):** ReWaWi meldet sich
  bei verbundenem Support-Schluessel alle 10 Minuten beim SupportHub
  (Heartbeat: Version, Status, Disk, Uptime, Backup-Frische, Fehler 24 h) und
  holt Befehle ab: `backup` (eigener DB-Dump gzipped ins Backups-Volume
  `/app/backups`, Frische-Stempel wird gesetzt), `diagnose` (Metadaten-Paket),
  `update-hinweis` (wird lokal als Support-Meldung registriert), `ping`→pong.
  Bei Hub-Ausfall laeuft die App still weiter. Ohne Schluessel passiert
  nichts. Grenzen eingehalten: keine Shell, keine Kundendaten — nur Metadaten.
- **Support: manueller Hub-Takt** (Admin) — ein Klick statt 10 Minuten warten
  (Diagnose-Lektion aus dem PaWaWi-Bau).
- Neues Docker-Volume `backups-daten` fuer die Hub-Backups.
- Spec-Faelle aus dem PaWaWi-Bau eingearbeitet: optionale Felder werden
  weggelassen statt null gesendet; Logging pro Takt im Container-Log.

## [1.9.2] — 2026-08-31

### Neu

- **Magic Import erkennt NEM-/Produktlisten (.docx):** Word-Listen werden
  analysiert und als „Produkt-/NEM-Liste → Lieferschein" geroutet. Bei
  erkanntem Kundennamen wird der Lieferschein-Entwurf direkt angelegt
  (inkl. Verlinkung); ohne Kundentreffer verweist der Hinweis auf
  Lieferscheine → NEM-Word-Import (Kunde waehlbar).
- **Rechnung aus Lieferschein:** Am finalisierten Lieferschein erscheint
  „Rechnung erstellen" — Rechnungs-Entwurf mit Positionen, Preisen aus dem
  Produktstamm (Kundenkonditionen zuerst), Fuzzy-Match auf die
  Positionsnamen; der Lieferschein wird mit der Rechnung verknuepft.
  Weg: Lieferung vor Rechnung (GoBD-sauber).

## [1.9.1] — 2026-08-31

### Fehlerbehebungen

- **Produktiv-Start repariert:** Dynamische Builtin-Imports im
  SumUp-PDF-Parser erzeugten im gebuendelten `dist/boot.js` einen doppelten
  `createRequire`-Import (SyntaxError beim Start, Crash-Loop, 502). Jetzt
  statische Imports. Neue SOP-Stufe: nach dem Build wird `node dist/boot.js`
  mindestens bis zur Laufzeit-Umgebung gestartet (Parse-Check).

## [1.9.0] — 2026-08-28

### Neu

- **Statistik verstaendlicher:** Erklaer-Bubbles (?) an allen Kennzahlen —
  netto vs. brutto und Umsatz vs. Zahlungseingang werden jetzt erklaert
  (loest die „Juli-Verwirrung": Eingaenge brutto nach Zahlungsdatum koennen
  ueber dem Netto-Umsatz liegen). Umsatz-Karten zeigen netto gross + brutto
  klein. Verlaufs-Balken sind anklickbar und zeigen die Monats-Zusammensetzung.
- **Liquiditaetsplanung (Statistik):** Jahresmatrix mit Umsatz netto/brutto,
  Einnahmen (Zahlungsdatum) und Ausgaben (Eingangsrechnungen) je Monat —
  Balken anklickbar (Zusammensetzung, offene Belege). Monatsbudget
  einstellbar (PiggyBank), Erreichung absolut + prozentual, Ampel
  gut/mittel/schlecht mit Klartext-Satz. Export als CSV und als SVG-Grafik.
  Fusszeile: „Kunden schulden dir X / du musst noch Y zahlen".
- **Mahn-Automatik in der Uebersicht:** Karte „Mahnwesen — Handlungsbedarf"
  listet ueberfaellige Rechnungen mit Kunde, Nummer, Fälligkeit, offenem
  Betrag, bisheriger Stufen-Anzahl und direktem Button „Erinnern" /
  „Anmahnen (Stufe n)" zur Rechnung. Faellig, wenn noch keine Stufe rausging
  oder die Frist der letzten Stufe abgelaufen ist.

## [1.8.0] — 2026-08-28

### Neu

- **Produkt-Suche ueberall:** Produktstamm-Auswahl in Rechnung, Angebot,
  Bestellung und Lieferschein jetzt mit Suchfeld und tippfehlertoleranter
  Fuzzy-Suche (findet auch naheliegende Begriffe). Dieselbe Suche steckt in
  der Bezeichnungs-Zeile jeder freien Position — Tippen zeigt Vorschlaege,
  Klick uebernimmt Name, Beschreibung, Einheit, Preis (inkl. Kundenkondition)
  und USt-Satz.
- **NEM-/Word-Import:** Lieferscheine koennen aus Word-Dateien (.docx)
  erzeugt werden — einheitliche Tabellen-Vorlage und alte Freitext-Listen
  werden erkannt. Artikel werden automatisch dem Produktstamm zugeordnet
  (Fuzzy-Match, Vorschau mit Ampel), der Kunde wird aus dem Dokumentnamen
  vorgeschlagen. Ergebnis: Lieferschein-Entwurf.
- **Rabatte in Rechnungen:** neue Spalte „Rabatt" je Position (% oder
  Festwert in der konfigurierbaren Waehrung) plus Hauptrabatt auf Belegebene
  mit optionalem Addier-Modus. PDF, XRechnung (EN16931 AllowanceCharges) und
  Summen rechnen konsistent; Duplizieren uebernimmt Rabatte.
- **Angebote: neue Statuslogik** — offen (= versendet), bestaetigt (gruen),
  abgelehnt, verstrichen (automatisch bei ueberschrittenem Gueltigkeitsdatum).
  Finalisieren fragt jetzt das Angebotszeitfenster: 7 / 14 / 30 Tage oder
  freie Tageszahl. Umwandeln in Rechnung aus offen/bestaetigt.
- **Einstellungen: Waehrung waehlbar** (Symbol/Code, z. B. €, $, CHF) —
  Grundlage fuer Auslandslieferungen.

### Fehlerbehebungen

- Angebots-PDF trug im Metadaten-Titel faelschlich „Gutschrift" (jetzt
  „Angebot").
- Rechnungsliste: ueberfaellige Rechnungen zeigen nur noch das
  Ueberfaellig-Label, nicht mehr mehrere Badges gleichzeitig.
- XRechnung-Versand: die im Versand-Dialog eingetragene Empfaenger-Adresse
  wird jetzt auch als Kaeufer-Adresse (BT-49) verwendet — kein Zwang mehr,
  sie vorher beim Kunden zu hinterlegen. Optional nach dem Versand als
  Standard-E-Mail des Kunden speichern (Checkbox).

## [1.7.2] — 2026-08-23

### Neu

- **Banking: SumUp-Kontoauszug als PDF importieren.** Der Auszug aus dem
  SumUp-Geschaeftskonto („Geschaeftskonto → Kontoauszug", PDF mit Textebene)
  wird jetzt direkt gelesen — ohne OCR. Inklusive stabiler Transaktions-IDs
  (formatuebergreifender Duplikat-Schutz mit dem CSV-Vollexport), Saldo nach
  jeder Buchung und **Pruefsummen-Abgleich** (Anfangsguthaben + Buchungen =
  Endguthaben) mit Anzeige im Importergebnis. Nicht genehmigte Buchungen
  werden uebersprungen und beim naechsten Auszug automatisch nachgeholt.

## [1.7.1] — 2026-08-23

### Sicherheit

- **DB-Fehler werden maskiert:** Rohe Treiberfehler (Query-Text, Parameter,
  Schema-Details) gehen bei Datenbank-Ausfaellen nicht mehr an den Client.
  Der tRPC-errorFormatter zeigt eine generische Meldung; volle Details stehen
  ausschliesslich im Server-Log. Fachliche Fehlermeldungen bleiben unberuehrt.
  (Muster uebernommen aus Dr.PaWaWi v1.7.3)

### Robustheit

- **Nummernkreis-Selbstheilung beim Boot:** Zaehler (Rechnung, Angebot,
  Lieferschein, Bestellung, Gutschrift) werden beim Start automatisch auf die
  hoechste real vergebene Nummer angehoben, falls sie zurueckliegen — schuetzt
  vor ER_DUP_ENTRY nach Altbestand-Importen oder Reparatur-Eingriffen.
  Es wird niemals abgesenkt. (Muster aus Dr.PaWaWi v1.7.2)
- **Migrations-Wachtest:** Neuer statischer Test (`api/migrate.test.ts`)
  verhindert AFTER-Verweise auf spaeter angelegte Spalten, Doppel-Anlagen und
  Selbstreferenzen bereits zur Build-Zeit.

## [1.7.0] — 2026-08-10

### Neu

- **Zeiterfassung:** Neuer Menuepunkt mit vier Bereichen
  - **Stempeln:** Start/Stop pro Mitarbeiter (inkl. optionalem Kunden und
    Taetigkeits-Notiz), laufende Stempel mit Sekunden-Timer; nur ein
    laufender Stempel pro Mitarbeiter
  - **Eintraege:** Filter (Mitarbeiter, Kunde, Zeitraum, nur offene,
    Suche), sortierbare Tabelle mit H:mm-Anzeige, manuelles Anlegen,
    **GoBD-Freigabe** (gesperrte/abgerechnete Eintraege unveraenderbar),
    Löschen nur solange offen
  - **Auswertung:** Stunden-Matrix pro Mitarbeiter x Kunde je Monat
  - **Mitarbeiter:** Stamm mit Farbe und Stundensatz
- **Stunden → Rechnungsentwurf:** Offene Eintraege eines Kunden
  auswaehlen und per Klick als Rechnungspositionen abrechnen (Menge in
  Stunden, Preis aus Stundensatz-Produkt oder Mitarbeiter-Satz);
  Eintraege werden mit der Rechnung verknuepft und sind damit
  abgerechnet

### Technisch

- Neue Tabellen `mitarbeiter` und `zeiteintraege` (Selbst-Migration beim
  Start; FKs auf customers und invoices)

## [1.6.4] — 2026-08-10

### Neu

- **Demo-PC:** **Scene-2005-Theme** (Emo/MySpace-Look als umschaltbares
  Layout im Startmenue, mit eigenem Pop-Punk-Loop), **h4x0r t3rm1n4l**
  liegt jetzt versteckt im Startmenue statt als Desktop-Icon, und die
  Demo-Dateien loesen per Klick einen gefuehrten Flow aus (Download +
  ReWaWi-Fenster springt auf den passenden Import + Hinweis-Bubble) —
  ersetzt das im Browser technisch nicht machbare Drag&Drop zwischen
  Desktop und iframe; Desktop-Icons liegen nicht mehr ueber den Fenstern

## [1.6.3] — 2026-08-10

### Neu

- **Demo-PC:** Fenster jetzt **skalierbar** (rechte Kante, untere Kante,
  Ecke unten rechts); Versionsanzeige im Boot und Startmenue wird
  **dynamisch** aus der laufenden App gelesen (kein hardcodierter Stand
  mehr); beim Maximieren bleibt die Desktop-Icon-Spalte sichtbar

## [1.6.2] — 2026-08-10

### Neu

- **Demo-PC: Party-Pack** (`/xp-desktop/`): **Minesweeper** als spielbares
  Fenster-Game (9x9, Flaggen, Smiley-Reset), **h4x0r t3rm1n4l** als
  Fake-Hacker-Konsole mit Tipp-Animation und Fortschrittsbalken, und ein
  **Musik-Toggle** im Startmenue mit Eurodance-Loop (lizenzfrei generiert)

### Behoben

- **Magic Import reagierte nicht mehr auf Drag&Drop:** Ein Fehler beim
  Lesen oder Analysieren einer Datei (z. B. ungueltiges XML) brach den
  gesamten Vorgang still ab — jetzt Fehler-Banner in der UI, und die
  serverseitige Analyse faengt Fehler pro Datei ab (eine kaputte Datei
  blockiert den Rest nicht mehr)

## [1.6.1] — 2026-08-09

### Neu

- **PraxiOS Demo-PC (XP-Desktop):** Simulierter Frueh-2000er-Desktop als
  spielerischer Einstieg in die Live-Demo (`/xp-desktop/` in der App):
  Boot-Sequenz, verschiebbare Fenster mit ReWaWi-Iframe (gleiche Origin),
  Demo-Dateien-Ordner (Test-XRechnung, SumUp-Vollexport, Scan-PDF,
  Kunden-CSV), Startmenue mit Hintergrund-Wahl (Wiese/Herbst/Abend) und
  Sound-Chimes — alle Assets lizenzfrei generiert

### Behoben

- **Unternehmen/Einstellungen:** Bei fehlenden Firmendaten (z. B. nach
  uebersprungener Ersteinrichtung) erscheint jetzt ein klarer Hinweis
  statt endlosem „Lade …"
- **Eingangsbelege:** Query-Fehler werden als Fehlermeldung angezeigt
  statt irrtuemlich leerer Liste

## [1.6.0] — 2026-08-09

### Neu

- **Unternehmen (Company Control):** Neuer Menuepunkt — alle registrierten
  Kennnummern an einem Ort: Handelsregister, Steuernummer, USt-IdNr.,
  EORI, Betriebsnummer (Agentur fuer Arbeit), BG-Mitgliedsnummer, IHK/HWK
  und SEPA-Glaeubiger-ID; fehlende Nummern werden oben angemahnt.
  Dazu **freie Kennwerte** (beliebige weitere Nummern) mit
  **Beleg-Verknuepfung** zum Post Manager (Bescheid direkt erreichbar)
- **Rechnungen-Seitenpanel:** Klick auf eine Rechnung oeffnet rechts ein
  Panel statt direkt die Detailseite — Schnellblick (Kunde, Brutto/Offen,
  Fälligkeit), **Verlauf/Timeline** (Entwurf → Finalisierung →
  E-Mail-Versand → Zahlung/Bank-Zuordnung → Gutschriften) und Aktionen:
  Öffnen, PDF, Vorschau, **Duplizieren** (Kopf + Positionen in neuen
  Entwurf), Gutschrift, **Archivieren/Entarchivieren**, Löschen
  (Entwurf)
- **Archiv-Filter:** Die Rechnungen-Liste filtert standardmaessig auf
  nicht-archivierte Belege; Archivierte sind ueber den Filter
  „Archiviert" erreichbar (GoBD: nichts wird geloescht)
- **Regelwerk Post Manager:** Lieferanten bekommen eine
  **Standard-Kategorie** (Stammdaten); eingescannte Belege dieses
  Lieferanten schlagen Kategorie, Konto und USt-Satz automatisch vor —
  bei OCR-Erkennung und bei manueller Absenderwahl (überschreibbar)
- **Banking:** Verwendungszweck per Klick auf die Zeile als Volltext
  aufklappbar (inkl. Gebühr und Import-Referenz)

### Technisch

- Neue Tabelle `company_kennwerte`; neue Spalten `invoices.archiviert`,
  `suppliers.kategorie_id` und fuenf Kennnummern in `company_settings`
  (Selbst-Migration beim Start)

## [1.5.0] — 2026-08-04

### Neu

- **Eingangsbelege — die zentrale Eingangsseite:** Die bisherige
  „E-Rechnungen"-Seite wird zur kompletten Eingangs-Uebersicht mit Tabs
  (Deeplinks via `?tab=`):
  - **Rechnungen:** gebuchte Eingangsrechnungen wie bisher — plus
    **Summen-Chips** (Offen/Ueberfaellig/Bezahlt) und **CSV-Export**
    (inkl. Konto/Gegenkonto) fuer die buchhalterische Auswertung
  - **Lieferscheine / Gutschriften / Archiv:** die GoBD-Ablage aus dem
    Post Manager — sortierbare, durchsuchbare Liste mit PDF-/Bild-Viewer
    (nur ansehen; Bearbeiten per Klick im Post Manager)
- **Schnellwechsel-Links:** Auf den Seiten Rechnungen, Lieferscheine,
  Gutschriften und Bestellungen oben rechts direkt zur passenden
  Eingangs-Ansicht springen (z. B. Lieferscheine → Eingangslieferscheine)
- **Post-Manager-Deeplink:** `/posteingang?beleg=ID` oeffnet ein Dokument
  direkt (z. B. aus dem Eingangsbelege-Viewer)

### Behoben

- Post Manager: Spalte „Eingang" zeigte Datum falsch formatiert an
  (Timestamp wurde als Text statt ISO gelesen)

## [1.4.0] — 2026-08-04

### Neu

- **Massen-Upload im Post Manager:** Ganze Scan-Stapel auf einmal hochladen
  (Mehrfachauswahl, 10er-Pakete mit Fortschrittsanzeige, bis 30 Dateien je
  Paket, 12 MB pro Datei) — mit Typ-Vorwahl; nach dem Upload oeffnet sich
  direkt der erste Beleg zur Erfassung
- **Neue Dokumenttypen:** Neben Rechnung und Sonstiges jetzt auch
  **Lieferschein** und **Gutschrift** (Eingang) — mit Filter, Badge in der
  Liste und Auswahl im Erfassungsformular; buchbar bleiben nur Rechnungen
  (Schutz besteht), Lieferscheine/Gutschriften werden GoBD-sicher abgelegt
  und erfasst
- **Durchraster-Workflow:** Pfeil-Navigation im Beleg-Dialog (Position
  x/y der gefilterten Liste) und **„Buchen & naechster"** — speichert,
  bucht und springt direkt zum naechsten offenen Beleg (ideal fuer den
  Digitalisierungs-Marathon)
- **Rechnungen-Tabelle:** Alle sieben Spalten jetzt per Klick sortierbar
  (Nummer, Kunde, Datum, Fällig, Status, Brutto, Offen) — die Sortierung
  war vorbereitet, aber nie an die Koepfe angeschlossen

### Technisch

- Selbst-Migration kann jetzt auch Struktur-Updates an bestehenden Tabellen
  (hier: `post_eingang.typ`-Enum um `lieferschein`/`gutschrift`) —
  idempotent per information_schema-Check, wie gehabt beim Start

## [1.3.1] — 2026-08-04

### Neu

- **SumUp-Konto Vollexport:** Der 15-spaltige SumUp-Transaktionsbericht
  wird jetzt nativ erkannt und importiert — deutsches Datumsformat
  („03.08.26, 17:54"), Betrag aus Rechnungsbetrag eingehend/ausgehend,
  Zahlungsreferenz (z. B. „Rechnung Nr.431260") landet im Zweck und
  ermoeglicht Auto-Matching auf Eingangsrechnungen, Gebuehren und Saldo
  werden uebernommen, Fremdwaehrungs-Abrechnungen (z. B. USD) erscheinen
  als Hinweis im Zweck (gebucht wird der EUR-Rechnungsbetrag)
- **Duplikat-Schutz per Transaktions-ID:** SumUp-Buchungen werden an ihrer
  stabilen ID erkannt — identische Betraege (z. B. zwei gleiche
  Rueckerstattungen) bleiben korrekt unterscheidbar, erneute Importe
  ueberspringen sicher
- **Vorgemerkte Buchungen** („In Bearbeitung", abgelehnt, fehlgeschlagen)
  werden mit Zaehler-Hinweis uebersprungen und nach Statuswechsel beim
  naechsten Import automatisch nachgeholt

## [1.3.0] — 2026-08-03

### Neu

- **Banking — das große Bank-Update:** Kontoauszuege werden jetzt dauerhaft
  je Bankkonto gespeichert (Duplikat-Erkennung per Hash), nicht mehr nur
  fluechtig durchgematcht
  - **Konto-Karten:** Saldo je Konto (aus Saldo-Spalte oder berechnet),
    offene Posten, letzte Buchung, letzter Import — beliebig viele Konten
  - **Ein- UND Ausgaenge:** Import verarbeitet jetzt auch Ausgaben;
    Auto-Matching ordnet Ausgaenge offenen Eingangsrechnungen zu
    (Betrag/Lieferant/Nummer im Zweck)
  - **Transaktionsliste:** Suche, Status-/Richtungs-/Zeitraum-Filter,
    sortierbare Spalten; Saldo-Spalte im Mapping (neu)
  - **Zuordnung in beide Richtungen:** von der Transaktion zur Rechnung
    UND von der Rechnung zur Transaktion (neue Sektion „Bank-Zuordnung"
    im Rechnungsdetail, mit passenden Vorschlaegen); Loesen bucht die
    Zahlung sauber zurueck
  - **Kontoauszug als PDF:** aktuelle Ansicht (Zeitraum waehlbar) als
    sauberer Auszug mit Summen und Salden
  - **Import-Historie:** Chargen je Konto mit Summen, Duplikaten,
    Loeschfunktion (solange nichts davon verbucht ist); ignorieren/
    reaktivieren fuer private oder interne Buchungen
- **Alle Tabellen sortierbar:** Klick auf jede Spaltenueberschrift schaltet
  auf-/absteigend um (Angebote, Gutschriften, Lieferscheine, Bestellungen,
  Post Manager, Zahlungsziele neu; Rechnungen/Kunden/Produkte/Lieferanten/
  E-Rechnungen/Lager hatten es bereits)
- **Suche in allen Listen:** Rechnungen, Angebote, Gutschriften,
  Lieferscheine, Bestellungen, E-Rechnungen, Post Manager, Zahlungsziele,
  Banking

### Technisch

- Neue Tabellen `bank_importe` und `bank_transaktionen` (Selbst-Migration
  beim Start; GoBD: zugeordnete Transaktionen sind loeschgeschuetzt)

## [1.2.2] — 2026-08-03

### Behoben

- **Rechnungserstellung nach Altbestand-Import blockiert:** Der Import
  (SumUp-PDF/XRechnung/CSV) hebt den eigenen Nummernkreis jetzt an, wenn
  eine importierte Original-Nummer dem eigenen Format (JJJJ-NNN) entspricht;
  die Finalisierung ueberspringt belegte Nummern zusaetzlich automatisch,
  statt mit ER_DUP_ENTRY zu scheitern
- **Selbst-Migration brach auf Bestandsdatenbanken ab:** `post_eingang`
  wurde vor `kategorien` angelegt (FK-Reihenfolge) und ein Fehler stoppte
  alle Folgeschritte — dadurch fehlten `email_konten`, `kontenrahmen` und
  `kategorien` komplett (IMAP-Fehler im Log). Reihenfolge korrigiert, jeder
  Migrationsschritt laeuft jetzt isoliert mit eigenem Fehler-Log

### Technisch

- `docker-compose.yml`: Secrets nur noch per Umgebungsvariable
  (`.env`/`docker-compose.override.yml`), kein Klartext-Default mehr;
  DB-Healthcheck liest das Passwort selbst aus der Container-Umgebung
  (funktioniert mit jedem Passwort, keine Handanpassung mehr noetig)

## [1.2.1] — 2026-08-01

### Neu

- **SumUp-Rechnungs-PDF-Import:** Beim Rechnungen-Import werden jetzt auch
  die von SumUp erzeugten Rechnungs-PDFs erkannt (Text-PDF, lokal per
  pdftotext — keine Cloud), inkl. Positionen, Summen, Zahlungsstatus und
  Plausibilitaets-Warnungen; stornierte Belege werden abgewiesen
  (Storno bitte manuell als Gutschrift erfassen). Hintergrund: Die
  SumUp-Exportdateien waren fuer eine GoBD-konforme Uebernahme zu
  unvollstaendig.
- **Magic Import:** SumUp-PDFs werden erkannt und zum Altbestand-Import
  geroutet (neue Route „altbestand").
- **XRechnung im Altbestand-Import:** Ausgehende XRechnung-XMLs koennen
  ebenfalls dateibasiert als Altbestand eingebucht werden.

## [1.2.0] — 2026-07-29

### Neu

- **Magic Import:** Neue Seite „Import" — eine Upload-Tür für alles
  (Drag&Drop, bis zu 10 Dateien). Erkennung serverseitig: XRechnung-XML und
  ZUGFeRD-PDF werden direkt als E-Rechnung gebucht, Scans (PDF/JPG/PNG) gehen
  in den Post Manager, SumUp-CSVs (Kunden/Produkte/Bank) werden erkannt und
  zum passenden Bereich gelotst
- **Post Manager:** Eingang für eingescannte Post — Beleg hochladen
  (unveränderbar in der Datenbank, GoBD), per Formular erfassen (Absender,
  Rechnungsnummer, Betrag, Fälligkeit, Wiedervorlage, Konto/Gegenkonto,
  Kategorie), per Klick als Eingangsrechnung buchen (mit Duplikat-Prüfung);
  sonstige Dokumente mit Wiedervorlage-Datum ablegen
- **OCR-Vorschlag:** Belege lokal auf dem Server erkennen lassen (Tesseract
  mit deutschem Sprachpaket im Docker-Image — keine Cloud-KI). Betrag, IBAN,
  Rechnungsnummer, Daten und Fälligkeit werden als Vorschlag mit
  Konfidenz-Farben in die Korrektur-Maske gefüllt; Absender wird gegen
  Lieferanten gematcht
- **Zahlungsziele:** Neue Ansicht mit offenen Eingangsrechnungen,
  Post-Fristen und Wiedervorlagen (überfällig markiert, Bezahlt-Haken) —
  als Liste und als Monatskalender. **ICS-Abo:** geheime Kalender-URL
  (`/ics/zahlungsziele.ics?token=…`) für Google/Outlook/Apple Kalender,
  Token in den Einstellungen neu erzeugbar
- **E-Mail-Eingang (IMAP):** beliebig viele Postfächer in den Einstellungen
  hinterlegen (z. B. rechnung@, post@, befunde@…) — jedes mit eigener Route
  (Rechnung/Sonstiges), Intervall-Abruf im Hintergrund, Verbindungstest,
  verschlüsselte Passwörter; PDF-/Bild-Anhänge landen automatisch im Post
  Manager (Quelle „E-Mail · <Postfach>")
- **Kontierung:** komplette Kontenrahmen SKR03 **und** SKR04 als Basisdaten
  (289/254 Konten, werden beim Start vorbefüllt), dazu pflegbare
  **Kategorien** als Schnellauswahl mit Konto-Mapping; Konto/Gegenkonto am
  Beleg und an der Eingangsrechnung
- **DATEV-Export Eingangsseite:** Eingangsrechnungen wandern jetzt mit in den
  Buchungsstapel (Soll Aufwandskonto an Kreditor, Vorsteuer-BU 9/8; Kreditor
  = Kreditor-Startnummer + Lieferanten-ID, sonst Sammelkonto; neue Felder
  Kreditor-Startnummer und Standard-Aufwandskonto in den Einstellungen)

### Technisch

- Neue Tabellen `post_eingang`, `email_konten`, `kontenrahmen`, `kategorien`
  sowie Spalten `incoming_invoices.konto/gegenkonto` und
  `company_settings.ics_token/kreditor_startnummer/aufwandskonto_default`
  (Selbst-Migration beim Start)
- Dockerfile bringt `tesseract-ocr` (+ deutsches Sprachpaket) und
  `poppler-utils` mit — beim nächsten `docker compose up -d --build` werden
  sie installiert
- Kontenrahmen-Basisdaten: community-kuratiertes Dataset (MIT), in der App
  beliebig erweiterbar

## [1.1.0] — 2026-07-26

### Neu

- **In-App-Support:** Support-Button in der Übersicht öffnet einen Dialog
  (Frage/Problem/Idee/Fehler) mit Versand per SMTP an den PraxiOS-Support;
  Hinweis auf Support-Pakete integriert
- **Fehler-Melder:** Bei Abstürzen erscheint ein Fenster mit
  „Fehler melden / Ohne Meldung neu laden" (inkl. transparenter Vorschau der
  übertragenen Daten); nicht-fatale Hintergrundfehler werden als kleine Karte
  mit Melden/Ignorieren angezeigt
- Lokale Protokollierung aller Meldungen (Tabelle `support_meldungen`,
  per Selbst-Migration angelegt)
- **SupportHub-Verbindung:** Instanz kann per Support-Schlüssel mit einem
  PraxiOS SupportHub verbunden werden (Übersicht → Support → „Support-Schlüssel
  vorhanden?"); Meldungen landen dann direkt als Ticket beim Dienstleister,
  Paket-Status (Basis/Standard/Premium) wird im Dialog angezeigt; SMTP bleibt
  Fallback bei Hub-Ausfall oder ohne Verbindung

### Technisch

- SMTP-Zugang in gemeinsames Modul `api/lib/smtp.ts` ausgelagert
  (Belegversand + Support nutzen denselben Code)
- Zentrale Versionskonstante `api/lib/version.ts`

## [1.0.0] — 2026-07-24

Erstes öffentliches Release. 🎉

### Enthalten

- Rechnungen (GoBD-Nummernkreise, Teilzahlung, Storno), Gutschriften, Angebote,
  Mahnwesen (PDF + E-Mail), Serien-Rechnungen
- XRechnung 3.0 (KoSIT-validiert), E-Rechnung-Empfang (XML + ZUGFeRD-PDF)
- E-Mail-Versand per SMTP (verschlüsselte Zugangsdaten, Versandprotokoll)
- Kunden/Produkte/Lieferanten, EK/VK + Konditionen, CSV-Importe,
  Altbestand-Import mit Original-Nummern, Nutzungsnachweis-Schnittstelle
- Lager mit Handy-Scan (Code128/PZN/DataMatrix), Etiketten-Druck, Preisvergleich
- Kontoauszug-Import mit Auto-Matching, DATEV-Buchungsstapel (EXTF 700)
- Statistik + UStVA-Hilfsblatt, Benutzerverwaltung (Rollen, scrypt),
  Ersteinrichtungs-Wizard, PWA (mobil), Design-System (Akzentfarben, 3 PDF-Layouts)
- Docker-Betrieb, Selbst-Migration, update.sh, zweisprachige Doku
