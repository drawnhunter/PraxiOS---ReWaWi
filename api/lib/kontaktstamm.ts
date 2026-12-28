// ── Zentraler Kontaktstamm (v1.23.0) ───────────────────────────────────────
// Alle fachlichen Lese-/Schreibwege für Kunden und Lieferanten laufen durch
// diese Helper. Die öffentlichen IDs bleiben die bisherigen customers.id bzw.
// suppliers.id; kontakte.id ist ausschließlich die interne Kartei-ID.
import { desc, eq, isNotNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { kontakte } from "@db/schema";
import { getDb } from "../queries/connection";

async function invalidierePseudonymCache(): Promise<void> {
  const { pseudonymCacheLeeren } = await import("./pseudonym");
  pseudonymCacheLeeren();
}

export type KontaktTyp = "kontakt" | "kunde" | "lieferant" | "beides";
export type KontaktStamm = typeof kontakte.$inferSelect;
export type PartnerArt = "kunde" | "lieferant";

export interface KontaktEingabe {
  typ?: KontaktTyp;
  name?: string | null;
  vorname?: string | null;
  zusatz?: string | null;
  email?: string | null;
  telefon?: string | null;
  firma?: string | null;
  strasse?: string | null;
  hausnummer?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string | null;
  ustIdNr?: string | null;
  zahlungszielTage?: number | null;
  kategorieId?: number | null;
  debitornummer?: number | null;
  kreditornummer?: number | null;
  synonym?: string | null;
  bemerkung?: string | null;
  notizen?: string | null;
  archiviert?: boolean;
  erstelltVon?: "agent" | "mensch" | "system";
}

export interface PartnerStamm {
  id: number;
  kontaktId: number;
  typ: KontaktTyp;
  name: string;
  vorname: string | null;
  zusatz: string | null;
  strasse: string;
  strasseName: string;
  hausnummer: string | null;
  plz: string;
  ort: string;
  land: string;
  email: string | null;
  telefon: string | null;
  firma: string | null;
  ustIdNr: string | null;
  zahlungszielTage: number | null;
  kategorieId: number | null;
  debitornummer: number | null;
  kreditornummer: number | null;
  synonym: string | null;
  notizen: string | null;
  bemerkung: string | null;
  archiviert: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function normalisiereEmail(email: string | null | undefined): string | null {
  const wert = email?.trim().toLowerCase() ?? "";
  return wert || null;
}

export function normalisiereName(name: string | null | undefined): string {
  return (name ?? "").trim().toLocaleLowerCase("de-DE").replace(/\s+/g, " ");
}

/** Zerlegt bisherige kombinierte Straßenangaben für die neue getrennte Maske. */
export function teileStrasse(wert: string | null | undefined): { strasse: string | null; hausnummer: string | null } {
  const gesamt = wert?.trim().replace(/\s+/g, " ") ?? "";
  if (!gesamt) return { strasse: null, hausnummer: null };
  const treffer = /^(.*?)(?:\s+|,\s*)(\d+\s*[a-zA-Z]?(?:\s*[-/]\s*\d+\s*[a-zA-Z]?)?)$/.exec(gesamt);
  if (!treffer || !treffer[1].trim()) return { strasse: gesamt, hausnummer: null };
  return {
    strasse: treffer[1].trim().replace(/,$/, ""),
    hausnummer: treffer[2].replace(/\s+/g, ""),
  };
}

export function strasseKombinieren(strasse: string | null | undefined, hausnummer: string | null | undefined): string {
  return [strasse?.trim(), hausnummer?.trim()].filter(Boolean).join(" ");
}

export function typAusRollen(kundenId: number | null, lieferantId: number | null): KontaktTyp {
  if (kundenId != null && lieferantId != null) return "beides";
  if (kundenId != null) return "kunde";
  if (lieferantId != null) return "lieferant";
  return "kontakt";
}

function alsPartner(k: KontaktStamm, art: PartnerArt): PartnerStamm {
  const id = art === "kunde" ? k.kundenId : k.lieferantId;
  if (id == null) throw new Error(`Kontakt #${k.id} ist kein ${art === "kunde" ? "Kunde" : "Lieferant"}.`);
  return {
    id,
    kontaktId: k.id,
    typ: k.typ,
    name: k.name,
    vorname: k.vorname,
    zusatz: k.zusatz,
    strasse: strasseKombinieren(k.strasse, k.hausnummer),
    strasseName: k.strasse ?? "",
    hausnummer: k.hausnummer,
    plz: k.plz ?? "",
    ort: k.ort ?? "",
    land: k.land,
    email: k.email,
    telefon: k.telefon,
    firma: k.firma,
    ustIdNr: k.ustIdNr,
    zahlungszielTage: k.zahlungszielTage,
    kategorieId: k.kategorieId,
    debitornummer: k.debitornummer,
    kreditornummer: k.kreditornummer,
    synonym: k.synonym,
    notizen: k.bemerkung ?? k.notiz,
    bemerkung: k.bemerkung ?? k.notiz,
    archiviert: k.archiviert,
    createdAt: k.createdAt,
    updatedAt: k.updatedAt,
  };
}

function passtZurSuche(k: KontaktStamm, suche?: string): boolean {
  const q = suche?.trim().toLocaleLowerCase("de-DE");
  if (!q) return true;
  return [k.name, k.vorname, k.firma, k.ort, k.plz, k.email, k.bemerkung, k.notiz]
    .some((wert) => wert?.toLocaleLowerCase("de-DE").includes(q));
}

export async function kundeFinden(id: number): Promise<PartnerStamm | undefined> {
  const k = await getDb().query.kontakte.findFirst({ where: eq(kontakte.kundenId, id) });
  return k ? alsPartner(k, "kunde") : undefined;
}

export async function lieferantFinden(id: number): Promise<PartnerStamm | undefined> {
  const l = await getDb().query.kontakte.findFirst({ where: eq(kontakte.lieferantId, id) });
  return l ? alsPartner(l, "lieferant") : undefined;
}

export async function listeKunden(suche?: string, inklArchivierte = false): Promise<PartnerStamm[]> {
  const rows = await getDb()
    .select()
    .from(kontakte)
    .where(isNotNull(kontakte.kundenId))
    .orderBy(desc(kontakte.createdAt), desc(kontakte.id));
  return rows
    .filter((k) => (inklArchivierte || !k.archiviert) && passtZurSuche(k, suche))
    .map((k) => alsPartner(k, "kunde"));
}

export async function listeLieferanten(suche?: string, inklArchivierte = false): Promise<PartnerStamm[]> {
  const rows = await getDb()
    .select()
    .from(kontakte)
    .where(isNotNull(kontakte.lieferantId))
    .orderBy(desc(kontakte.createdAt), desc(kontakte.id));
  return rows
    .filter((l) => (inklArchivierte || !l.archiviert) && passtZurSuche(l, suche))
    .map((l) => alsPartner(l, "lieferant"));
}

/**
 * Dedupe-Reihenfolge: normalisierte E-Mail vor Name+PLZ. Ein bereits mit
 * derselben Rolle belegter Stammkontakt wird nicht erneut verwendet, damit bei
 * historischen Dubletten keine bisherige Kunden-/Lieferanten-ID verloren geht.
 */
export function dedupeKontakt(
  alle: KontaktStamm[],
  quelle: { name: string; email?: string | null; plz?: string | null },
  art?: PartnerArt,
): KontaktStamm | undefined {
  const frei = art
    ? alle.filter((k) => (art === "kunde" ? k.kundenId : k.lieferantId) == null)
    : alle;
  const email = normalisiereEmail(quelle.email);
  if (email) {
    const perMail = frei.find((k) => normalisiereEmail(k.email) === email);
    if (perMail) return perMail;
  }
  const name = normalisiereName(quelle.name);
  const plz = quelle.plz?.trim() ?? "";
  if (!name || !plz) return undefined;
  return frei.find((k) => normalisiereName(k.name) === name && (k.plz?.trim() ?? "") === plz);
}

function felderAusEingabe(input: KontaktEingabe): Partial<typeof kontakte.$inferInsert> {
  const patch: Partial<typeof kontakte.$inferInsert> = {};
  const textfelder = [
    "vorname", "zusatz", "telefon", "firma", "plz", "ort", "ustIdNr", "synonym",
  ] as const;
  for (const feld of textfelder) {
    const wert = input[feld];
    if (wert !== undefined) Object.assign(patch, { [feld]: wert?.trim() || null });
  }
  if (input.name !== undefined) {
    const name = input.name?.trim() ?? "";
    if (!name) throw new Error("Name darf nicht leer sein.");
    patch.name = name;
  }
  if (input.email !== undefined) patch.email = normalisiereEmail(input.email);
  if (input.land !== undefined) patch.land = input.land?.trim() || "Deutschland";
  if (input.strasse !== undefined) {
    if (input.hausnummer === undefined) {
      const teile = teileStrasse(input.strasse);
      patch.strasse = teile.strasse;
      patch.hausnummer = teile.hausnummer;
    } else {
      patch.strasse = input.strasse?.trim() || null;
    }
  }
  if (input.hausnummer !== undefined) patch.hausnummer = input.hausnummer?.trim() || null;
  if (input.bemerkung !== undefined || input.notizen !== undefined) {
    patch.bemerkung = (input.bemerkung !== undefined ? input.bemerkung : input.notizen)?.trim() || null;
  }
  for (const feld of ["zahlungszielTage", "kategorieId", "debitornummer", "kreditornummer"] as const) {
    if (input[feld] !== undefined) Object.assign(patch, { [feld]: input[feld] });
  }
  if (input.archiviert !== undefined) patch.archiviert = input.archiviert;
  return patch;
}

async function naechstePartnerId(art: PartnerArt): Promise<number> {
  const tabelle = art === "kunde" ? "customers" : "suppliers";
  const spalte = art === "kunde" ? "kunden_id" : "lieferant_id";
  const [rows] = (await getDb().execute(sql.raw(
    `SELECT GREATEST(COALESCE((SELECT MAX(id) FROM ${tabelle}), 0), COALESCE((SELECT MAX(${spalte}) FROM kontakte), 0)) + 1 AS n`,
  ))) as unknown as [{ n: number | string }[], unknown];
  return Number(rows[0]?.n ?? 1);
}

async function partnerSpeichern(art: PartnerArt, input: KontaktEingabe, id?: number): Promise<PartnerStamm> {
  const db = getDb();
  const rollenFeld = art === "kunde" ? "kundenId" : "lieferantId";
  const bestehend = id === undefined ? undefined : await db.query.kontakte.findFirst({
    where: eq(art === "kunde" ? kontakte.kundenId : kontakte.lieferantId, id),
  });
  if (id !== undefined && !bestehend) {
    throw new Error(`${art === "kunde" ? "Kunde" : "Lieferant"} nicht gefunden.`);
  }

  let kontakt = bestehend;
  if (!kontakt) {
    const alle = await db.select().from(kontakte);
    kontakt = dedupeKontakt(alle, {
      name: input.name?.trim() ?? "",
      email: input.email,
      plz: input.plz,
    }, art);
  }

  const partnerId = id ?? await naechstePartnerId(art);
  const kundenId = art === "kunde" ? partnerId : kontakt?.kundenId ?? null;
  const lieferantId = art === "lieferant" ? partnerId : kontakt?.lieferantId ?? null;
  const patch = felderAusEingabe(input);
  Object.assign(patch, {
    [rollenFeld]: partnerId,
    typ: typAusRollen(kundenId, lieferantId),
  });
  if (!kontakt?.synonym && !patch.synonym) {
    patch.synonym = `${art === "kunde" ? "K" : "L"}-${String(partnerId).padStart(4, "0")}`;
  }

  let kontaktId = kontakt?.id;
  if (kontaktId == null) {
    const [neu] = await db.insert(kontakte).values({
      name: input.name?.trim() || "—",
      land: "Deutschland",
      ...patch,
      quelle: art,
      erstelltVon: input.erstelltVon ?? "mensch",
    }).$returningId();
    kontaktId = neu.id;
  } else {
    await db.update(kontakte).set(patch).where(eq(kontakte.id, kontaktId));
  }
  const gespeichert = await db.query.kontakte.findFirst({ where: eq(kontakte.id, kontaktId) });
  if (!gespeichert) throw new Error("Kontakt konnte nach dem Speichern nicht gelesen werden.");
  await invalidierePseudonymCache();
  return alsPartner(gespeichert, art);
}

export async function kundeSpeichern(input: KontaktEingabe, id?: number): Promise<PartnerStamm> {
  return partnerSpeichern("kunde", input, id);
}

export async function lieferantSpeichern(input: KontaktEingabe, id?: number): Promise<PartnerStamm> {
  return partnerSpeichern("lieferant", input, id);
}

/** Neue Kartei-Kontakte inklusive optionaler Kunden-/Lieferantenrolle. */
export async function kontaktAnlegen(input: KontaktEingabe): Promise<KontaktStamm> {
  const typ = input.typ ?? "kontakt";
  if (typ === "kunde") {
    const k = await kundeSpeichern(input);
    return (await getDb().query.kontakte.findFirst({ where: eq(kontakte.id, k.kontaktId) }))!;
  }
  if (typ === "lieferant") {
    const l = await lieferantSpeichern(input);
    return (await getDb().query.kontakte.findFirst({ where: eq(kontakte.id, l.kontaktId) }))!;
  }

  const db = getDb();
  const patch = felderAusEingabe(input);
  if (!patch.name) throw new Error("Name fehlt.");
  if (typ === "beides") {
    const kundenId = await naechstePartnerId("kunde");
    const lieferantId = await naechstePartnerId("lieferant");
    Object.assign(patch, { typ, kundenId, lieferantId });
    if (!patch.synonym) patch.synonym = `K-${String(kundenId).padStart(4, "0")}`;
  } else {
    if (patch.email) {
      const vorhanden = dedupeKontakt(await db.select().from(kontakte), {
        name: patch.name,
        email: patch.email,
        plz: patch.plz,
      });
      if (vorhanden) throw new Error(`Kontakt existiert bereits (#${vorhanden.id} ${vorhanden.name}).`);
    }
    patch.typ = "kontakt";
  }
  const [neu] = await db.insert(kontakte).values({
    land: "Deutschland",
    quelle: "manuell",
    erstelltVon: input.erstelltVon ?? "mensch",
    ...patch,
  } as typeof kontakte.$inferInsert).$returningId();
  const angelegt = await db.query.kontakte.findFirst({ where: eq(kontakte.id, neu.id) });
  if (!angelegt) throw new Error("Kontakt konnte nach dem Anlegen nicht gelesen werden.");
  await invalidierePseudonymCache();
  return angelegt;
}

/** Bestehenden Kartei-Kontakt ändern; vorhandene Finanzrollen nie still entfernen. */
export async function kontaktAktualisieren(id: number, input: KontaktEingabe): Promise<KontaktStamm> {
  const db = getDb();
  const kontakt = await db.query.kontakte.findFirst({ where: eq(kontakte.id, id) });
  if (!kontakt) throw new Error("Kontakt nicht gefunden.");
  const patch = felderAusEingabe(input);
  if (input.typ !== undefined) {
    const willKunde = input.typ === "kunde" || input.typ === "beides";
    const willLieferant = input.typ === "lieferant" || input.typ === "beides";
    if (!willKunde && kontakt.kundenId != null) {
      throw new Error("Die Kundenrolle ist mit Bestandsbelegen verknüpft und kann nicht entfernt werden.");
    }
    if (!willLieferant && kontakt.lieferantId != null) {
      throw new Error("Die Lieferantenrolle ist mit Bestandsbelegen verknüpft und kann nicht entfernt werden.");
    }
    const kundenId = kontakt.kundenId ?? (willKunde ? await naechstePartnerId("kunde") : null);
    const lieferantId = kontakt.lieferantId ?? (willLieferant ? await naechstePartnerId("lieferant") : null);
    Object.assign(patch, { typ: input.typ, kundenId, lieferantId });
    if (!kontakt.synonym && !patch.synonym && kundenId != null) {
      patch.synonym = `K-${String(kundenId).padStart(4, "0")}`;
    } else if (!kontakt.synonym && !patch.synonym && lieferantId != null) {
      patch.synonym = `L-${String(lieferantId).padStart(4, "0")}`;
    }
  }
  if (Object.keys(patch).length === 0) throw new Error("Nichts zu ändern.");
  await db.update(kontakte).set(patch).where(eq(kontakte.id, id));
  const aktualisiert = await db.query.kontakte.findFirst({ where: eq(kontakte.id, id) });
  if (!aktualisiert) throw new Error("Kontakt konnte nach dem Speichern nicht gelesen werden.");
  await invalidierePseudonymCache();
  return aktualisiert;
}
