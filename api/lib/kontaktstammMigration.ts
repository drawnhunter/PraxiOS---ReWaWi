// ── Einmalige, idempotente Übernahme der Alttabellen in den Kontaktstamm ────
// Die Alttabellen werden bewusst nicht geleert oder umbenannt: Sie bleiben als
// Migrationsquelle und für die Vergabe kollisionsfreier historischer IDs lesbar.
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { kontakte } from "@db/schema";
import {
  dedupeKontakt,
  normalisiereEmail,
  teileStrasse,
  typAusRollen,
  type KontaktStamm,
  type PartnerArt,
} from "./kontaktstamm";

interface AltPartner {
  id: number;
  name: string;
  synonym?: string | null;
  zusatz?: string | null;
  strasse?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string | null;
  email?: string | null;
  telefon?: string | null;
  ustIdNr?: string | null;
  zahlungszielTage?: number | null;
  debitornummer?: number | null;
  notizen?: string | null;
  kategorieId?: number | null;
  archiviert?: boolean | number | null;
  createdAt?: Date | string | null;
  // db.execute liefert rohe MySQL-Spaltennamen; ORM-Tests nutzen Camel-Case.
  ust_id_nr?: string | null;
  zahlungsziel_tage?: number | string | null;
  kategorie_id?: number | string | null;
  created_at?: Date | string | null;
}

function text(wert: unknown): string | null {
  return typeof wert === "string" && wert.trim() ? wert.trim() : null;
}

function nummer(wert: unknown): number | null {
  return wert == null || wert === "" ? null : Number(wert);
}

/** Reine Auswahl für Migrationstests und die eigentliche Datenmigration. */
export function migrationsTreffer(
  kontakte: KontaktStamm[],
  quelle: { name: string; email?: string | null; plz?: string | null },
  art: PartnerArt,
): KontaktStamm | undefined {
  // Bereits vergebene IDs werden vom Aufrufer zuerst exakt aufgelöst. Hier nur
  // rollenfreie Ziele zulassen, damit zwei historische IDs nie kollidieren.
  return dedupeKontakt(kontakte, quelle, art);
}

export function kontaktWerteAusAltbestand(alt: AltPartner, art: PartnerArt) {
  const strasse = teileStrasse(alt.strasse);
  const kundenId = art === "kunde" ? Number(alt.id) : null;
  const lieferantId = art === "lieferant" ? Number(alt.id) : null;
  return {
    typ: typAusRollen(kundenId, lieferantId),
    kundenId,
    lieferantId,
    name: String(alt.name).trim(),
    zusatz: text(alt.zusatz),
    email: normalisiereEmail(alt.email),
    telefon: text(alt.telefon),
    strasse: strasse.strasse,
    hausnummer: strasse.hausnummer,
    plz: text(alt.plz),
    ort: text(alt.ort),
    land: text(alt.land) ?? "Deutschland",
    ustIdNr: text(alt.ustIdNr ?? alt.ust_id_nr),
    zahlungszielTage: nummer(alt.zahlungszielTage ?? alt.zahlungsziel_tage),
    kategorieId: nummer(alt.kategorieId ?? alt.kategorie_id),
    debitornummer: nummer(alt.debitornummer),
    synonym: text(alt.synonym) ?? `${art === "kunde" ? "K" : "L"}-${String(alt.id).padStart(4, "0")}`,
    bemerkung: text(alt.notizen),
    archiviert: Boolean(alt.archiviert),
    quelle: art,
    erstelltVon: "system",
    ...((alt.createdAt ?? alt.created_at) ? { createdAt: new Date((alt.createdAt ?? alt.created_at)!) } : {}),
  };
}

async function tabelleVorhanden(tabelle: string): Promise<boolean> {
  const dbName = new URL(process.env.DATABASE_URL!).pathname.replace(/^\//, "").split("?")[0];
  const [rows] = (await getDb().execute(sql.raw(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA='${dbName}' AND TABLE_NAME='${tabelle}'`,
  ))) as unknown as [{ n: number | string }[], unknown];
  return Number(rows[0]?.n ?? 0) > 0;
}

async function migrierePartner(art: PartnerArt): Promise<{ neu: number; verbunden: number; vorhanden: number }> {
  const db = getDb();
  const tabelle = art === "kunde" ? "customers" : "suppliers";
  if (!(await tabelleVorhanden(tabelle)) || !(await tabelleVorhanden("kontakte"))) {
    return { neu: 0, verbunden: 0, vorhanden: 0 };
  }
  const [altRows] = (await db.execute(sql.raw(`SELECT * FROM ${tabelle} ORDER BY id`))) as unknown as [AltPartner[], unknown];
  const stats = { neu: 0, verbunden: 0, vorhanden: 0 };

  for (const alt of altRows) {
    const vorhandenerKontakt = await db.query.kontakte.findFirst({
      where: eq(art === "kunde" ? kontakte.kundenId : kontakte.lieferantId, Number(alt.id)),
    });
    if (vorhandenerKontakt) {
      stats.vorhanden++;
      continue;
    }

    const kontaktRows: KontaktStamm[] = await db.select().from(kontakte).orderBy(asc(kontakte.id));
    const ziel = migrationsTreffer(kontaktRows, alt, art);
    const werte = kontaktWerteAusAltbestand(alt, art);

    if (!ziel) {
      await db.execute(sql`
        INSERT INTO kontakte
          (typ, kunden_id, lieferant_id, name, zusatz, email, telefon, strasse, hausnummer,
           plz, ort, land, ust_id_nr, zahlungsziel_tage, kategorie_id, debitornummer,
           synonym, bemerkung, archiviert, quelle, erstellt_von, created_at)
        VALUES
          (${werte.typ}, ${werte.kundenId}, ${werte.lieferantId}, ${werte.name}, ${werte.zusatz},
           ${werte.email}, ${werte.telefon}, ${werte.strasse}, ${werte.hausnummer}, ${werte.plz},
           ${werte.ort}, ${werte.land}, ${werte.ustIdNr}, ${werte.zahlungszielTage},
           ${werte.kategorieId}, ${werte.debitornummer}, ${werte.synonym}, ${werte.bemerkung},
           ${werte.archiviert}, ${werte.quelle}, ${werte.erstelltVon}, ${werte.createdAt ?? new Date()})
      `);
      stats.neu++;
      continue;
    }

    // Bei einer Zusammenführung die Finanzdaten der fachlichen Alttabelle
    // bevorzugen; nicht vorhandene Werte der Mail-Kartei bleiben erhalten.
    const kundenId = art === "kunde" ? Number(alt.id) : ziel.kundenId;
    const lieferantId = art === "lieferant" ? Number(alt.id) : ziel.lieferantId;
    await db.execute(sql`
      UPDATE kontakte SET
        typ = ${typAusRollen(kundenId, lieferantId)},
        kunden_id = ${kundenId},
        lieferant_id = ${lieferantId},
        name = ${werte.name || ziel.name},
        zusatz = ${werte.zusatz ?? ziel.zusatz},
        email = ${werte.email ?? ziel.email},
        telefon = ${werte.telefon ?? ziel.telefon},
        strasse = ${werte.strasse ?? ziel.strasse},
        hausnummer = ${werte.hausnummer ?? ziel.hausnummer},
        plz = ${werte.plz ?? ziel.plz},
        ort = ${werte.ort ?? ziel.ort},
        land = ${werte.land || ziel.land},
        ust_id_nr = ${werte.ustIdNr ?? ziel.ustIdNr},
        zahlungsziel_tage = ${werte.zahlungszielTage ?? ziel.zahlungszielTage},
        kategorie_id = ${werte.kategorieId ?? ziel.kategorieId},
        debitornummer = ${werte.debitornummer ?? ziel.debitornummer},
        synonym = ${ziel.synonym ?? werte.synonym},
        bemerkung = ${werte.bemerkung ?? ziel.bemerkung ?? ziel.notiz},
        archiviert = ${Boolean(ziel.archiviert || werte.archiviert)}
      WHERE id = ${ziel.id}
    `);
    stats.verbunden++;
  }
  return stats;
}

/** Nach den Schema-Schritten in api/migrate.ts aufrufen. */
export async function migriereKontaktstamm(): Promise<void> {
  if (!(await tabelleVorhanden("kontakte"))) return;
  // Alt-Notiz nur einmal übernehmen; spätere Kartei-Änderungen nicht überschreiben.
  await getDb().execute(sql`
    UPDATE kontakte SET bemerkung = notiz
    WHERE (bemerkung IS NULL OR bemerkung = '') AND notiz IS NOT NULL AND notiz <> ''
  `);
  const kunden = await migrierePartner("kunde");
  const lieferanten = await migrierePartner("lieferant");
  await getDb().execute(sql`
    UPDATE kontakte SET typ = CASE
      WHEN kunden_id IS NOT NULL AND lieferant_id IS NOT NULL THEN 'beides'
      WHEN kunden_id IS NOT NULL THEN 'kunde'
      WHEN lieferant_id IS NOT NULL THEN 'lieferant'
      ELSE 'kontakt'
    END
  `);
  console.log(
    `[migrate] Kontaktstamm: Kunden ${kunden.neu} neu/${kunden.verbunden} verbunden/${kunden.vorhanden} bereits migriert; ` +
    `Lieferanten ${lieferanten.neu} neu/${lieferanten.verbunden} verbunden/${lieferanten.vorhanden} bereits migriert.`,
  );
}
