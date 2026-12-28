// ── Agent-API (Kimi Claw) ──────────────────────────────────────────────────
// REST-Endpunkte für externe Agenten unter /api/agent/* — Bearer-Token-Auth
// (sha256 in agent_tokens), Autonomie-Stufe aus company_settings:
//   vorschlag     = Lesen + Entwürfe/Aufgaben/Kunden; kein Versand
//   vollautomatik = zusätzlich Beleg-Versand per E-Mail
// Jede Schreib-Aktion wird in agent_log auditiert (sichtbar in Einstellungen).
import { Hono } from "hono";
import { createHash, randomBytes } from "node:crypto";
import { eq, desc } from "drizzle-orm";
import { getDb } from "./queries/connection";
import {
  agentTokens, agentAufgaben, agentLog, companySettings,
  invoices, invoiceItems, reminders, bankImporte,
} from "@db/schema";
import {
  kundeFinden, kundeSpeichern, listeKunden,
  kontaktAktualisieren, kontaktAnlegen,
  type KontaktEingabe,
} from "./lib/kontaktstamm";
import { APP_VERSION } from "./lib/version";
import { heuteBerlin, tageAddieren } from "./lib/datum";
import { computeTotals, centToDecimal } from "./queries/invoicing";
import { besterTreffer } from "@contracts/fuzzy";
import { autonomieFuerToken, idempotenzSchluessel, pseudonymisierungFuerToken, type TokenAutonomie } from "./lib/agentEinstellungen";

// Token-Zeile (agent_tokens) steht nach der Auth-Middleware im Kontext
declare module "hono" {
  interface ContextVariableMap {
    agentToken: typeof agentTokens.$inferSelect;
  }
}

const app = new Hono();

function hashToken(t: string): string {
  return createHash("sha256").update(t).digest("hex");
}

/** Neues Token erzeugen (Klartext nur bei der Anlage sichtbar). */
export function erzeugeAgentToken(): string {
  return `ax_${randomBytes(24).toString("hex")}`;
}
export { hashToken };

// ── Auth-Middleware (+ Token-Kontext + Idempotenz-Keys) ───────────────────
app.use("*", async (c, next) => {
  const kopf = c.req.header("authorization") ?? "";
  const token = kopf.startsWith("Bearer ") ? kopf.slice(7).trim() : "";
  if (!token) return c.json({ fehler: "Bearer-Token fehlt (Authorization: Bearer ax_…)" }, 401);
  const treffer = await getDb().query.agentTokens.findFirst({
    where: eq(agentTokens.tokenHash, hashToken(token)),
  });
  if (!treffer || !treffer.aktiv) return c.json({ fehler: "Token ungültig oder deaktiviert." }, 401);
  getDb()
    .update(agentTokens)
    .set({ letzteNutzung: new Date() })
    .where(eq(agentTokens.id, treffer.id))
    .catch(() => undefined);
  c.set("agentToken", treffer);

  // Idempotenz: POST mit Idempotenz-Key → gespeicherte Antwort replayen (Retry-sicher)
  const idemKey = c.req.header("idempotenz-key") ?? c.req.header("idempotency-key");
  if (c.req.method === "POST" && idemKey) {
    const { agentIdempotenz } = await import("@db/schema");
    const db = getDb();
    let bodyText = "";
    try { bodyText = await c.req.raw.clone().text(); } catch { /* leer/optional */ }
    const { pseudonymAktiv } = await import("./lib/pseudonym");
    const schluessel = idempotenzSchluessel({
      tokenId: treffer.id,
      pfad: c.req.path,
      body: bodyText,
      pseudonym: pseudonymisierungFuerToken(treffer, await pseudonymAktiv()),
      key: idemKey,
    });
    const bekannt = await db.query.agentIdempotenz.findFirst({
      where: eq(agentIdempotenz.schluessel, schluessel),
    });
    if (bekannt) {
      return new Response(bekannt.antwortJson ?? "{}", {
        status: bekannt.status,
        headers: { "content-type": "application/json", "x-idempotent-replay": "1" },
      });
    }
    await next();
    try {
      const klon = c.res.clone();
      const antwort = await klon.text();
      if (klon.status < 500) {
        await db
          .insert(agentIdempotenz)
          .values({ schluessel, endpunkt: c.req.path, status: klon.status, antwortJson: antwort })
          .catch(() => undefined);
      }
    } catch { /* Idempotenz darf nie blockieren */ }
    return;
  }
  return next();
});

/** Granulare Autonomie: vollautomatik erlaubt alles; sonst Token-Freigabeliste (Adresse oder @domain). */
async function versandErlaubt(c: { get: (k: string) => unknown }, empfaenger: string[]): Promise<{ ok: boolean; via: string }> {
  const token = c.get("agentToken") as (TokenAutonomie & { freigabeEmpfaenger?: string | null }) | undefined;
  const stufe = await autonomie(token);
  if (stufe === "vollautomatik") return { ok: true, via: "vollautomatik" };
  let liste: string[] = [];
  try {
    liste = token?.freigabeEmpfaenger ? (JSON.parse(token.freigabeEmpfaenger) as string[]) : [];
  } catch { liste = []; }
  if (liste.length === 0) return { ok: false, via: "gesperrt" };
  const norm = liste.map((x) => x.toLowerCase().trim());
  const alleOk = empfaenger.every((e) => {
    const adr = e.toLowerCase().trim();
    const dom = adr.split("@")[1] ?? "";
    return norm.includes(adr) || norm.includes(`@${dom}`);
  });
  return alleOk ? { ok: true, via: "freigabeliste" } : { ok: false, via: "gesperrt" };
}

async function audit(aktion: string, details?: unknown) {
  try {
    await getDb().insert(agentLog).values({
      aktion,
      details: details === undefined ? null : JSON.stringify(details).slice(0, 4000),
    });
  } catch { /* Audit darf nie blockieren */ }
}

async function autonomie(token?: TokenAutonomie): Promise<"vorschlag" | "vollautomatik"> {
  const s = await getDb().query.companySettings.findFirst({
    where: eq(companySettings.id, 1),
    columns: { agentAutonomie: true },
  });
  return autonomieFuerToken(token, s?.agentAutonomie === "vollautomatik" ? "vollautomatik" : "vorschlag");
}

// #191: fachliches Kalenderdatum in Europe/Berlin, nicht UTC (Vortag-Falle nach Mitternacht)
const heute = heuteBerlin;

// ── Lesen ──────────────────────────────────────────────────────────────────
app.get("/status", async (c) => {
  return c.json({ produkt: process.env.SUPPORT_PRODUKT || "ReWaWi", version: APP_VERSION, zeit: new Date().toISOString() });
});

app.get("/offene-rechnungen", async (c) => {
  const db = getDb();
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const rows = await db.select().from(invoices).where(eq(invoices.status, "finalisiert"));
  const h = heute();
  const offene = rows
    .filter((r) => Number(r.brutto) - Number(r.bezahltBetrag) > 0.004)
    .map((r) => ({
      id: r.id,
      nummer: r.nummer,
      kunde: agentName(karte, r.customerId, r.kundeName),
      kundenId: r.customerId,
      brutto: Number(r.brutto),
      offen: Number(r.brutto) - Number(r.bezahltBetrag),
      rechnungsdatum: r.rechnungsdatum,
      faelligkeitsdatum: r.faelligkeitsdatum,
      ueberfaellig: r.faelligkeitsdatum < h,
    }))
    .sort((a, b) => (a.faelligkeitsdatum < b.faelligkeitsdatum ? -1 : 1));
  return c.json({ anzahl: offene.length, ueberfaellig: offene.filter((o) => o.ueberfaellig).length, rechnungen: offene });
});

app.get("/entwuerfe", async (c) => {
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const rows = await getDb().query.invoices.findMany({
    where: eq(invoices.status, "entwurf"),
    orderBy: [desc(invoices.createdAt)],
  });
  return c.json({
    anzahl: rows.length,
    entwuerfe: rows.map((r) => ({
      id: r.id, kunde: agentName(karte, r.customerId, r.kundeName), kundenId: r.customerId,
      netto: Number(r.netto), brutto: Number(r.brutto), datum: r.rechnungsdatum,
      pdfNotiz: r.pdfNotiz ?? null, leistungsdatum: r.leistungsdatum ?? null, // v1.21.11 (#195)
    })),
  });
});

app.get("/kunden-ohne-rechnung", async (c) => {
  const tage = Math.max(7, Math.min(365, Number(c.req.query("tage") ?? "30")));
  const schwelle = new Date(Date.now() - tage * 86400000).toISOString().slice(0, 10);
  const db = getDb();
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const [alle, finale] = await Promise.all([
    listeKunden(undefined, true),
    db.select().from(invoices).where(eq(invoices.status, "finalisiert")),
  ]);
  const letzteJeKunde = new Map<number, string>();
  for (const r of finale) {
    const bisher = letzteJeKunde.get(r.customerId);
    if (!bisher || r.rechnungsdatum > bisher) letzteJeKunde.set(r.customerId, r.rechnungsdatum);
  }
  const faellig = alle
    .filter((k) => (letzteJeKunde.get(k.id) ?? "0000-00-00") < schwelle)
    .map((k) => ({
      id: k.id,
      name: agentName(karte, k.id, k.name),
      email: karte.aktiv && k.email ? `…@${k.email.split("@")[1] ?? ""}` : k.email,
      letzteRechnung: letzteJeKunde.get(k.id) ?? null,
    }))
    .sort((a, b) => ((a.letzteRechnung ?? "") < (b.letzteRechnung ?? "") ? -1 : 1));
  return c.json({ tage, anzahl: faellig.length, kunden: faellig });
});

app.get("/mahnungen", async (c) => {
  const db = getDb();
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const h = heute();
  const alle = await db.select().from(invoices).where(eq(invoices.status, "finalisiert"));
  const alleMahnungen = await db.select().from(reminders);
  const offene = alle.filter((r) => Number(r.brutto) - Number(r.bezahltBetrag) > 0.004 && r.faelligkeitsdatum < h);
  return c.json({
    anzahl: offene.length,
    faellig: offene.map((r) => {
      const stufen = alleMahnungen.filter((m) => m.invoiceId === r.id);
      const hoechste = stufen.reduce((a, m) => Math.max(a, m.stufe), 0);
      return {
        rechnungId: r.id, nummer: r.nummer, kunde: agentName(karte, r.customerId, r.kundeName),
        faelligkeitsdatum: r.faelligkeitsdatum,
        offen: Number(r.brutto) - Number(r.bezahltBetrag),
        stufenBisher: stufen.length, naechsteStufe: Math.min(3, hoechste + 1),
      };
    }),
  });
});

// ── Bank: Buchungen, Abgleich, Kontostand ──────────────────────────────────
app.get("/bankbuchungen", async (c) => {
  const tage = Math.max(1, Math.min(365, Number(c.req.query("tage") ?? "30")));
  const seit = new Date(Date.now() - tage * 86400000).toISOString().slice(0, 10);
  const { bankTransaktionen, bankAccounts } = await import("@db/schema");
  const { and, asc, gte, lte, like, or, eq: eqD } = await import("drizzle-orm");
  const { kategorien } = await import("@db/schema");
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  // Filter: q (Name/Zweck), von/bis (überschreibt tage), betragMin/Max, kontoId
  const q = c.req.query("q")?.trim();
  const von = c.req.query("von");
  const bis = c.req.query("bis");
  const betragMin = c.req.query("betragMin");
  const betragMax = c.req.query("betragMax");
  const kontoId = c.req.query("kontoId");
  const bedingungen = [];
  if (von && /^\d{4}-\d{2}-\d{2}$/.test(von)) bedingungen.push(gte(bankTransaktionen.datum, von));
  if (bis && /^\d{4}-\d{2}-\d{2}$/.test(bis)) bedingungen.push(lte(bankTransaktionen.datum, bis));
  if (!von && !bis) bedingungen.push(gte(bankTransaktionen.datum, seit));
  if (q) {
    const muster = `%${q}%`;
    bedingungen.push(or(like(bankTransaktionen.name, muster), like(bankTransaktionen.zweck, muster)));
  }
  if (betragMin !== undefined && betragMin !== "" && !Number.isNaN(Number(betragMin))) bedingungen.push(gte(bankTransaktionen.betrag, String(Number(betragMin))));
  if (betragMax !== undefined && betragMax !== "" && !Number.isNaN(Number(betragMax))) bedingungen.push(lte(bankTransaktionen.betrag, String(Number(betragMax))));
  if (kontoId) bedingungen.push(eqD(bankTransaktionen.bankAccountId, Number(kontoId)));
  const rows = await getDb()
    .select({ t: bankTransaktionen, konto: bankAccounts.bezeichnung, kategorieName: kategorien.name })
    .from(bankTransaktionen)
    .leftJoin(bankAccounts, eq(bankTransaktionen.bankAccountId, bankAccounts.id))
    .leftJoin(kategorien, eq(bankTransaktionen.kategorieId, kategorien.id))
    .where(bedingungen.length ? and(...bedingungen) : undefined)
    .orderBy(asc(bankTransaktionen.datum))
    .limit(1000);
  return c.json({
    tage,
    anzahl: rows.length,
    buchungen: rows.map((r) => ({
      id: r.t.id,
      datum: r.t.datum,
      betrag: Number(r.t.betrag),
      name: maskiereGegenstelle(karte, r.t.name),
      zweck: r.t.zweck,
      konto: r.konto,
      status: r.t.status,
      quellId: r.t.quellId,
      kategorieId: r.t.kategorieId,
      kategorieName: r.kategorieName,
      eingangsbelegId: r.t.incomingInvoiceId,
      gebuehr: r.t.gebuehr ? Number(r.t.gebuehr) : null,
    })),
  });
});

app.get("/bankbuchung/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { bankTransaktionen } = await import("@db/schema");
  const t = await getDb().query.bankTransaktionen.findFirst({
    where: eq(bankTransaktionen.id, id),
  });
  if (!t) return c.json({ fehler: "Buchung nicht gefunden." }, 404);
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({ ...t, name: maskiereGegenstelle(karte, t.name) });
});

app.get("/kontostand", async (c) => {
  const { bankAccounts, bankTransaktionen } = await import("@db/schema");
  const { and, asc, desc, sql } = await import("drizzle-orm");
  const db = getDb();
  const konten = await db.select().from(bankAccounts);
  const aus = [];
  for (const k of konten) {
    // Bus #176/#177: bei Tagesgleichheit gewinnt der NEUESTE Import (desc importId),
    // innerhalb eines Imports die NIEDRIGE id — CSV/PDF werden „neueste zuerst"
    // eingespielt, also trägt die erste Zeile des Tages den jüngsten Saldo.
    const letzteSaldo = await db
      .select({ saldo: bankTransaktionen.saldoNach })
      .from(bankTransaktionen)
      .where(and(eq(bankTransaktionen.bankAccountId, k.id), sql`${bankTransaktionen.saldoNach} IS NOT NULL`))
      .orderBy(desc(bankTransaktionen.datum), desc(bankTransaktionen.importId), asc(bankTransaktionen.id))
      .limit(1);
    const [agg] = await db
      .select({ summe: sql<string>`COALESCE(SUM(${bankTransaktionen.betrag}), 0)` })
      .from(bankTransaktionen)
      .where(eq(bankTransaktionen.bankAccountId, k.id));
    aus.push({
      kontoId: k.id,
      bankAccountId: k.id, // Alias — eindeutige Benennung für Import-Calls
      bezeichnung: k.bezeichnung,
      iban: k.iban,
      saldo: letzteSaldo[0]?.saldo !== null && letzteSaldo[0]?.saldo !== undefined
        ? Number(letzteSaldo[0].saldo)
        : Number(agg?.summe ?? 0),
      quelle: letzteSaldo.length > 0 ? "saldoNach" : "summe",
    });
  }
  return c.json({ konten: aus });
});

app.get("/zahlungsabgleich", async (c) => {
  const { autoMatch } = await import("./bankTransaktionenRouter");
  const { bankTransaktionen, bankAccounts } = await import("@db/schema");
  const { asc } = await import("drizzle-orm");
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const db = getDb();
  const offene = await db
    .select({ t: bankTransaktionen, konto: bankAccounts.bezeichnung })
    .from(bankTransaktionen)
    .leftJoin(bankAccounts, eq(bankTransaktionen.bankAccountId, bankAccounts.id))
    .where(eq(bankTransaktionen.status, "offen"))
    .orderBy(asc(bankTransaktionen.datum))
    .limit(60);
  const aus = [];
  for (const r of offene) {
    const vorschlag = await autoMatch({
      datum: r.t.datum,
      betrag: Number(r.t.betrag),
      name: r.t.name,
      zweck: r.t.zweck ?? "",
      gebuehr: r.t.gebuehr ? Number(r.t.gebuehr) : null,
      saldo: r.t.saldoNach ? Number(r.t.saldoNach) : null,
    });
    aus.push({
      transaktionId: r.t.id,
      datum: r.t.datum,
      betrag: Number(r.t.betrag),
      name: maskiereGegenstelle(karte, r.t.name),
      konto: r.konto,
      vorschlag: vorschlag
        ? {
            typ: vorschlag.typ,
            rechnungOderBeleg: vorschlag.nummer,
            kunde: maskiereGegenstelle(karte, vorschlag.bezeichner),
            offenBetrag: vorschlag.offenBetrag,
            sicherheit: vorschlag.sicherheit,
          }
        : null,
    });
  }
  return c.json({
    anzahl: aus.length,
    mitVorschlag: aus.filter((a) => a.vorschlag).length,
    buchungen: aus,
  });
});

// ── Kunden & Katalog & Einzelbeleg ─────────────────────────────────────────
app.get("/kunden", async (c) => {
  const rows = await listeKunden(undefined, true);
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: rows.length,
    kunden: rows.map((k) => ({
      id: k.id,
      name: agentName(karte, k.id, k.name),
      ...(karte.aktiv
        ? { ort: k.ort } // Pseudonym-Modus: nur Stadt-Ebene, keine Straße/PLZ/E-Mail
        : { zusatz: k.zusatz, strasse: k.strasse, plz: k.plz, ort: k.ort, land: k.land, email: k.email }),
      land: k.land,
      zahlungszielTage: k.zahlungszielTage,
    })),
  });
});

/** E-Mail → Kunde (Zuordnung Mail↔Kunde, ohne Klartext rauszugeben). */
app.get("/kunde/nach-email/:email", async (c) => {
  const email = decodeURIComponent(c.req.param("email")).toLowerCase().trim();
  const rows = await listeKunden(undefined, true);
  const treffer = rows.find((k) => k.email?.toLowerCase() === email) ?? null;
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  if (!treffer) return c.json({ ok: false, fehler: "Kein Kunde mit dieser E-Mail." }, 404);
  return c.json({ ok: true, kundenId: treffer.id, pseudonym: agentName(karte, treffer.id, treffer.name), ort: treffer.ort });
});

/** Name (fuzzy) → Kandidaten mit ID + Pseudonym. */
app.get("/kunde/nach-name/:name", async (c) => {
  const name = decodeURIComponent(c.req.param("name")).trim();
  if (name.length < 2) return c.json({ ok: false, fehler: "name zu kurz." }, 400);
  const rows = await listeKunden(undefined, true);
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const { fuzzyScore } = await import("@contracts/fuzzy");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const kandidaten = rows
    .map((k) => ({ k, score: fuzzyScore(k.name, name) }))
    .filter((x): x is { k: (typeof rows)[number]; score: number } => x.score !== null && x.score >= 55)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  return c.json({
    ok: true,
    anzahl: kandidaten.length,
    kandidaten: kandidaten.map(({ k, score }) => ({
      kundenId: k.id,
      pseudonym: agentName(karte, k.id, k.name),
      ort: k.ort,
      score,
    })),
  });
});

/** Alle Rechnungen eines Kunden (nicht nur offene) — Status, Beträge, Daten. */
app.get("/kunde/:id/rechnungen", async (c) => {
  const kundenId = Number(c.req.param("id"));
  const { desc } = await import("drizzle-orm");
  const rows = await getDb()
    .select()
    .from(invoices)
    .where(eq(invoices.customerId, kundenId))
    .orderBy(desc(invoices.rechnungsdatum))
    .limit(200);
  return c.json({
    anzahl: rows.length,
    rechnungen: rows.map((r) => ({
      id: r.id, nummer: r.nummer, status: r.status,
      datum: r.rechnungsdatum, faellig: r.faelligkeitsdatum,
      brutto: Number(r.brutto), bezahlt: Number(r.bezahltBetrag),
      offen: (Number(r.brutto) - Number(r.bezahltBetrag)).toFixed(2),
    })),
  });
});

/** Rechnungs-Suche: Nummer (Teilstring), Zeitraum, optional Status. */
app.get("/rechnungen", async (c) => {
  const { and, desc, gte, lte, like, eq: eqD } = await import("drizzle-orm");
  const q = c.req.query("q")?.trim();
  const von = c.req.query("von");
  const bis = c.req.query("bis");
  const status = c.req.query("status");
  const bedingungen = [];
  if (q) bedingungen.push(like(invoices.nummer, `%${q}%`));
  if (von && /^\d{4}-\d{2}-\d{2}$/.test(von)) bedingungen.push(gte(invoices.rechnungsdatum, von));
  if (bis && /^\d{4}-\d{2}-\d{2}$/.test(bis)) bedingungen.push(lte(invoices.rechnungsdatum, bis));
  if (status === "entwurf" || status === "finalisiert" || status === "storniert") bedingungen.push(eqD(invoices.status, status));
  const rows = await getDb()
    .select()
    .from(invoices)
    .where(bedingungen.length ? and(...bedingungen) : undefined)
    .orderBy(desc(invoices.rechnungsdatum))
    .limit(100);
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: rows.length,
    rechnungen: rows.map((r) => ({
      id: r.id, nummer: r.nummer, status: r.status, datum: r.rechnungsdatum,
      kunde: agentName(karte, r.customerId, r.kundeName),
      brutto: Number(r.brutto), bezahlt: Number(r.bezahltBetrag),
    })),
  });
});

app.get("/leistungskatalog", async (c) => {
  const rows = (await getDb().query.products.findMany()).filter((p) => p.aktiv);
  return c.json({
    anzahl: rows.length,
    produkte: rows.map((p) => ({
      id: p.id, name: p.name, artikelnummer: p.artikelnummer,
      beschreibung: p.beschreibung, einheit: p.einheit,
      preisNetto: Number(p.preisNetto), ustSatz: p.ustSatz, kategorie: p.kategorie,
    })),
  });
});

app.get("/rechnung/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const r = await getDb().query.invoices.findFirst({
    where: eq(invoices.id, id),
    with: { items: true },
  });
  if (!r) return c.json({ fehler: "Rechnung nicht gefunden." }, 404);
  r.items.sort((a, b) => a.position - b.position);
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    id: r.id, nummer: r.nummer, status: r.status,
    kunde: agentName(karte, r.customerId, r.kundeName), kundenId: r.customerId,
    rechnungsdatum: r.rechnungsdatum, faelligkeitsdatum: r.faelligkeitsdatum,
    // v1.21.11 (#195): Notiz + Leistungszeitraum für Agenten-Verifikation ausliefern
    pdfNotiz: r.pdfNotiz ?? null,
    leistungsdatum: r.leistungsdatum ?? null,
    netto: Number(r.netto), ust: Number(r.ust), brutto: Number(r.brutto),
    bezahltBetrag: Number(r.bezahltBetrag),
    positionen: r.items.map((it) => ({
      position: it.position, bezeichnung: it.bezeichnung, beschreibung: it.beschreibung,
      menge: Number(it.menge), einheit: it.einheit, einzelpreis: Number(it.einzelpreis), ustSatz: it.ustSatz,
    })),
  });
});

/** Body tolerant lesen: JSON, Formular ODER Rohtext mit Anführungszeichen-Mantel
    (Windows-curl schickt '-d \'{"a":1}\'' mit den einfachen Anführungszeichen im
    Body — das ist kein gültiges JSON und fraß bisher still den Stream). */
async function bodyLesen(c: { req: { json: () => Promise<Record<string, unknown>>; parseBody: () => Promise<Record<string, unknown>>; text: () => Promise<string> } }): Promise<Record<string, unknown>> {
  try {
    const j = await c.req.json();
    if (j && typeof j === "object") return j as Record<string, unknown>;
  } catch { /* Fallbacks weiter unten */ }
  try {
    const f = await c.req.parseBody();
    if (f && Object.keys(f).length > 0) return f as Record<string, unknown>;
  } catch { /* weiter */ }
  try {
    const roh = (await c.req.text()).trim().replace(/^'+|'+$/g, "").trim();
    if (roh.startsWith("{") || roh.startsWith("[")) {
      return JSON.parse(roh) as Record<string, unknown>;
    }
  } catch { /* unlesbar */ }
  return {};
}

/** items aus Body: echtes Array ODER JSON-String (Form-Data kann nicht verschachteln). */
function itemsNormalisieren(body: Record<string, unknown>): unknown[] {
  const roh = body.items;
  if (Array.isArray(roh)) return roh;
  if (typeof roh === "string") {
    try {
      const p = JSON.parse(roh);
      return Array.isArray(p) ? p : [];
    } catch { /* unten: Fehlermeldung */ }
  }
  return [];
}

/** Ausgangsrechnung per interner ID ODER Nummer (Agent denkt in Nummern). */
async function rechnungFinden(idOderNummer: number | string) {
  const db = getDb();
  const n = Number(idOderNummer);
  if (Number.isFinite(n) && n > 0 && String(idOderNummer).match(/^\d+$/)) {
    const perId = await db.query.invoices.findFirst({ where: eq(invoices.id, n) });
    if (perId) return perId;
  }
  return db.query.invoices.findFirst({ where: eq(invoices.nummer, String(idOderNummer)) });
}

// ── Zuordnung schreiben/loesen (produktionserprobte Logik mit Reversal) ────
app.post("/bankbuchung/:id/zuordnen", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const rechnungKey = body.rechnungId ?? body.nummer ?? null;
  const eingangsrechnungId = body.eingangsrechnungId ? Number(body.eingangsrechnungId) : null;
  if (!rechnungKey && !eingangsrechnungId) {
    return c.json({ ok: false, fehler: "rechnungId/nummer (Ausgangsrechnung) oder eingangsrechnungId (Eingangsbeleg) angeben." }, 400);
  }
  const { zuordneIntern } = await import("./bankTransaktionenRouter");
  try {
    if (rechnungKey) {
      const r = await rechnungFinden(rechnungKey as number | string);
      if (!r) {
        return c.json({ ok: false, fehler: `Ausgangsrechnung „${rechnungKey}" nicht gefunden — interne ID (z. B. 17) oder Nummer (z. B. 2026-017) angeben.` }, 404);
      }
      await zuordneIntern(id, "ausgang", r.id);
      await audit("buchung_zugeordnet", { transaktionId: id, typ: "ausgang", rechnungId: r.id, nummer: r.nummer });
      return c.json({ ok: true, typ: "ausgang", rechnungId: r.id, nummer: r.nummer });
    }
    await zuordneIntern(id, "eingang", eingangsrechnungId!);
    await audit("buchung_zugeordnet", { transaktionId: id, typ: "eingang", eingangsrechnungId });
    return c.json({ ok: true, typ: "eingang", eingangsrechnungId });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

/** #266: Bankbuchung mit bereits vollständig bezahltem Ziel verknüpfen — ohne Zahlung. */
app.post("/bankbuchung/:id/verknuepfen", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const rechnungKey = body.rechnungId ?? body.nummer ?? null;
  const eingangsrechnungKey = body.eingangsrechnungId ?? null;
  if (Boolean(rechnungKey) === Boolean(eingangsrechnungKey)) {
    return c.json({ ok: false, fehler: "Genau ein Ziel angeben: rechnungId/nummer ODER eingangsrechnungId." }, 400);
  }
  try {
    let typ: "ausgang" | "eingang";
    let zielId: number;
    if (rechnungKey) {
      const r = await rechnungFinden(rechnungKey as number | string);
      if (!r) return c.json({ ok: false, fehler: "Ausgangsrechnung nicht gefunden." }, 404);
      typ = "ausgang";
      zielId = r.id;
    } else {
      typ = "eingang";
      zielId = Number(eingangsrechnungKey);
    }
    if (!Number.isSafeInteger(zielId) || zielId <= 0) return c.json({ ok: false, fehler: "Ungültige Ziel-ID." }, 400);
    const { verknuepfeOhneZahlung } = await import("./bankTransaktionenRouter");
    const r = await verknuepfeOhneZahlung(id, typ, zielId);
    if (!r.bereits) {
      await audit("buchung_verknuepft_ohne_zahlungsaenderung", {
        transaktionId: id, typ, zielId, linkBetrag: r.plan?.linkBetrag,
        bankAlt: r.plan?.bankAlt, bankNeu: r.plan?.bankNeu,
        manuellAlt: r.plan?.manuellAlt, manuellNeu: r.plan?.manuellNeu,
      });
    }
    return c.json({
      ok: true,
      modus: "nur_verknuepfen",
      transaktionId: id,
      typ,
      ...(typ === "ausgang" ? { rechnungId: zielId } : { eingangsrechnungId: zielId }),
      zugeordneterBetrag: r.linkBetrag,
      bezahltBetragUnveraendert: true,
      bereitsVerknuepft: r.bereits,
    });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

app.post("/bankbuchung/:id/loesen", async (c) => {
  const id = Number(c.req.param("id"));
  const { zuordnungLoesenIntern } = await import("./bankTransaktionenRouter");
  try {
    await zuordnungLoesenIntern(id);
    await audit("buchung_zuordnung_geloesen", { transaktionId: id });
    return c.json({ ok: true });
  } catch (e) {
    return c.json({ fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

// ── Mahnung anlegen (Vorschlag — Versand bleibt beim Menschen) ─────────────
app.post("/mahnung", async (c) => {
  const body = await bodyLesen(c);
  const rechnungId = Number(body.rechnungId);
  const stufe = Number(body.stufe ?? 1);
  if (!rechnungId || ![1, 2, 3].includes(stufe)) {
    return c.json({ fehler: "rechnungId und stufe (1–3) nötig." }, 400);
  }
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, rechnungId) });
  if (!r) return c.json({ fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status !== "finalisiert") return c.json({ fehler: "Mahnungen gibt es nur zu finalisierten Rechnungen." }, 409);
  const offen = Number(r.brutto) - Number(r.bezahltBetrag);
  if (offen <= 0) return c.json({ fehler: "Die Rechnung ist bereits bezahlt." }, 409);

  const frist = new Date();
  frist.setDate(frist.getDate() + 10);
  const [{ id }] = await db
    .insert(reminders)
    .values({
      invoiceId: r.id,
      stufe,
      datum: heute(),
      zahlungsfrist: body.zahlungsfrist ? String(body.zahlungsfrist) : frist.toISOString().slice(0, 10),
      offenBetrag: offen.toFixed(2),
      bemerkung: "Per Agent-API (Kimi Claw) angelegt",
    })
    .$returningId();
  await audit("mahnung_angelegt", { id, rechnungId, stufe, nummer: r.nummer });
  return c.json({ ok: true, id, stufe, nummer: r.nummer, hinweis: "Mahnung angelegt — PDF/Versand erfolgt durch einen Menschen." });
});

// ── Entwurf löschen (nur Entwürfe, GoBD) ───────────────────────────────────
app.delete("/entwurf/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status !== "entwurf") return c.json({ fehler: "Nur Entwürfe sind löschbar (GoBD). Finalisierte Rechnungen bleiben unveränderbar." }, 409);
  await db.transaction(async (tx) => {
    await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
    await tx.delete(invoices).where(eq(invoices.id, id));
  });
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const kunde = agentName(karte, r.customerId, r.kundeName);
  await audit("entwurf_geloescht", { id, kunde });
  return c.json({ ok: true, geloescht: id, kunde });
});

app.get("/import-status", async (c) => {
  const rows = await getDb().query.bankImporte.findMany({ orderBy: [desc(bankImporte.createdAt)] });
  const letzter = rows[0];
  const tage = letzter
    ? Math.floor((Date.now() - letzter.createdAt.getTime()) / 86400000)
    : null;
  return c.json({
    letzterImport: letzter ? { datum: letzter.createdAt.toISOString(), dateiname: letzter.dateiname, zeilen: letzter.zeilen } : null,
    tageSeitImport: tage,
    erinnerungFaellig: tage === null || tage >= 5,
  });
});

// ── Aufgabenliste ──────────────────────────────────────────────────────────
app.get("/aufgaben", async (c) => {
  const rows = await getDb().query.agentAufgaben.findMany({ orderBy: [desc(agentAufgaben.createdAt)] });
  return c.json({
    offen: rows.filter((r) => !r.erledigt),
    erledigt: rows.filter((r) => r.erledigt).slice(0, 20),
  });
});

app.post("/aufgaben", async (c) => {
  const body = await bodyLesen(c);
  const text = String(body.text ?? "").trim();
  if (!text || text.length > 500) return c.json({ fehler: "text fehlt (max. 500 Zeichen)." }, 400);
  const faelligAm = body.faelligAm && /^\d{4}-\d{2}-\d{2}$/.test(String(body.faelligAm)) ? String(body.faelligAm) : null;
  const prioritaet = ["niedrig", "normal", "hoch"].includes(String(body.prioritaet)) ? String(body.prioritaet) : "normal";
  const referenz =
    body.referenz && typeof body.referenz === "object" && ["mail", "rechnung", "beleg"].includes(String((body.referenz as Record<string, unknown>).art))
      ? JSON.stringify(body.referenz)
      : null;
  const [{ id }] = await getDb()
    .insert(agentAufgaben)
    .values({ text, quelle: "agent", faelligAm, prioritaet, referenzJson: referenz })
    .$returningId();
  await audit("aufgabe_angelegt", { id, text, faelligAm, prioritaet });
  return c.json({ ok: true, id });
});

app.post("/aufgaben/:id/erledigt", async (c) => {
  const id = Number(c.req.param("id"));
  const db = getDb();
  const aufgabe = await db.query.agentAufgaben.findFirst({ where: eq(agentAufgaben.id, id) });
  if (!aufgabe) return c.json({ fehler: "Aufgabe nicht gefunden." }, 404);
  await db
    .update(agentAufgaben)
    .set({ erledigt: !aufgabe.erledigt, erledigtAm: aufgabe.erledigt ? null : new Date() })
    .where(eq(agentAufgaben.id, id));
  await audit("aufgabe_erledigt_gewechselt", { id, erledigt: !aufgabe.erledigt });
  return c.json({ ok: true, erledigt: !aufgabe.erledigt });
});

// ── Schreiben ──────────────────────────────────────────────────────────────
app.post("/kunde", async (c) => {
  const body = await bodyLesen(c);
  const name = String(body.name ?? "").trim();
  if (!name) return c.json({ fehler: "name fehlt." }, 400);
  const kunde = await kundeSpeichern({
    name,
    zusatz: body.zusatz ? String(body.zusatz) : null,
    strasse: String(body.strasse ?? "—"),
    plz: String(body.plz ?? "—"),
    ort: String(body.ort ?? "—"),
    land: body.land ? String(body.land) : "Deutschland",
    email: body.email ? String(body.email) : null,
  });
  await audit("kunde_angelegt", { id: kunde.id, kontaktId: kunde.kontaktId, name, synonym: kunde.synonym });
  return c.json({ ok: true, id: kunde.id, kontaktId: kunde.kontaktId, name, synonym: kunde.synonym });
});

app.post("/rechnung-entwurf", async (c) => {
  const body = await bodyLesen(c);
  const db = getDb();

  if (Object.keys(body).length === 0) {
    return c.json({
      fehler: "Body fehlt oder ist kein gültiges JSON. Hinweis: In Windows-curl doppelte Anführungszeichen nutzen bzw. -d @datei.json — einfache Anführungszeichen werden mitgesendet.",
    }, 400);
  }

  // v1.21.11 (#195): unbekannte Felder nicht mehr still verwerfen — 400 mit Klartext,
  // damit Tippfehler/Phantasie-Felder nicht unbemerkt untergehen
  const ERLAUBTE_FELDER = new Set([
    "kundenId", "id", "kunde", "items", "positionen", "zielTage", "pdfNotiz", "typ",
    "rechnungsdatum", "faelligkeitsdatum", "leistungsdatum", "behandlungszeitraum",
  ]);
  const unbekannt = Object.keys(body).filter((k) => !ERLAUBTE_FELDER.has(k));
  if (unbekannt.length > 0) {
    return c.json({
      ok: false,
      fehler: `Unbekannte(s) Feld(er): ${unbekannt.join(", ")}. Erlaubt: ${[...ERLAUBTE_FELDER].join(", ")}. Für den Leistungszeitraum: leistungsdatum oder Alias behandlungszeitraum (kommt aufs PDF).`,
    }, 400);
  }

  // Kunde: per ID, per ID im Feld kundenId, oder per Namen (Fuzzy)
  let kunde: Awaited<ReturnType<typeof kundeFinden>>;
  const idKandidat = body.kundenId ?? body.id;
  if (idKandidat) {
    kunde = await kundeFinden(Number(idKandidat));
  } else if (body.kunde) {
    const alle = await listeKunden(undefined, true);
    const t = besterTreffer(alle, String(body.kunde), (k) => k.name);
    kunde = t?.treffer;
  }
  if (!kunde) {
    return c.json({
      fehler: `Kunde nicht gefunden. Empfangen: kundenId=${String(body.kundenId ?? "—")}, kunde=${String(body.kunde ?? "—")}. IDs per GET /kunden prüfen; Name muss annähernd stimmen (Fuzzy).`,
    }, 404);
  }

  const items = itemsNormalisieren(body);
  if (items.length === 0) return c.json({ fehler: "items fehlt: [{bezeichnung, menge?, einzelpreis, ustSatz?}] — als Array im JSON oder als JSON-String im Form-Feld." }, 400);
  const positionen = (items as Record<string, unknown>[]).map((it, i: number) => ({
    position: i + 1,
    bezeichnung: String(it.bezeichnung ?? "").slice(0, 500),
    beschreibung: it.beschreibung ? String(it.beschreibung) : null,
    menge: String(it.menge ?? "1"),
    einheit: String(it.einheit ?? "Stück"),
    einzelpreis: String(it.einzelpreis ?? "0"),
    ustSatz: [19, 7, 0].includes(Number(it.ustSatz)) ? Number(it.ustSatz) : 19,
  }));
  if (positionen.some((p: { bezeichnung: string }) => !p.bezeichnung)) return c.json({ fehler: "Jede Position braucht eine bezeichnung." }, 400);

  const settings = await db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) });
  const zielTage = kunde.zahlungszielTage ?? settings?.standardZahlungsziel ?? 14;
  // #191: Kalenderdatum Berlin + reine Kalender-Arithmetik — „sofort" (0 Tage) ergibt
  // garantiert rechnungsdatum === faelligkeitsdatum, kein Vortag mehr.
  // Optional explizit: rechnungsdatum/faelligkeitsdatum (sofort = beide identisch)
  const heuteD = body.rechnungsdatum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.rechnungsdatum)) ? String(body.rechnungsdatum) : heute();
  const faellig = body.faelligkeitsdatum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.faelligkeitsdatum)) ? String(body.faelligkeitsdatum) : tageAddieren(heuteD, zielTage);
  if (faellig < heuteD) return c.json({ ok: false, fehler: `faelligkeitsdatum (${faellig}) darf nicht vor rechnungsdatum (${heuteD}) liegen.` }, 400);
  const standardBank = await db.query.bankAccounts.findFirst({ where: (b, { eq: e }) => e(b.istStandard, true) });

  const totals = computeTotals(positionen);
  // #123: typ akzeptiert "proforma" (Entwurf → proforma-setzen) für Vorschuss-Anforderungen
  const istProforma = body.typ === "proforma";
  const [{ id }] = await db
    .insert(invoices)
    .values({
      typ: istProforma ? "proforma" : "rechnung",
      customerId: kunde.id,
      rechnungsdatum: heuteD,
      faelligkeitsdatum: faellig,
      // v1.21.11 (#195): Leistungszeitraum auch annehmen (Alias behandlungszeitraum)
      leistungsdatum: String(body.leistungsdatum ?? body.behandlungszeitraum ?? "").slice(0, 120) || null,
      bankAccountId: standardBank?.id ?? null,
      kundeName: kunde.name,
      kundeZusatz: kunde.zusatz,
      kundeStrasse: kunde.strasse,
      kundePlz: kunde.plz,
      kundeOrt: kunde.ort,
      kundeLand: kunde.land,
      pdfNotiz: body.pdfNotiz ? String(body.pdfNotiz) : null,
      bemerkung: "Erstellt per Agent-API (Kimi Claw) — bitte prüfen.",
      netto: centToDecimal(totals.nettoCent),
      ust: centToDecimal(totals.ustCent),
      brutto: centToDecimal(totals.bruttoCent),
    })
    .$returningId();
  await db.insert(invoiceItems).values(
    positionen.map((p) => ({
      invoiceId: id,
      position: p.position,
      bezeichnung: p.bezeichnung,
      beschreibung: p.beschreibung,
      menge: p.menge,
      einheit: p.einheit,
      einzelpreis: p.einzelpreis,
      ustSatz: p.ustSatz,
    })),
  );
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const kundeAnzeige = agentName(karte, kunde.id, kunde.name);
  await audit("rechnung_entwurf", { id, kunde: kundeAnzeige, positionen: positionen.length, brutto: centToDecimal(totals.bruttoCent) });
  return c.json({ ok: true, id, kunde: kundeAnzeige, kundenId: kunde.id, brutto: centToDecimal(totals.bruttoCent), hinweis: "Entwurf angelegt — Freigabe erfolgt durch einen Menschen (oder Vollautomatik in Einstellungen)." });
});

/** Rechnungs-PDF als base64 (GoBD: dasselbe PDF wie im UI-Download; Proforma auch ohne Nummer). */
app.get("/rechnung/:id/pdf", async (c) => {
  const id = Number(c.req.param("id"));
  const r = await getDb().query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status === "entwurf") return c.json({ ok: false, fehler: "Entwurf — erst finalisieren oder als Proforma setzen." }, 409);
  const { ladeRechnungsBeleg, ladeDesign } = await import("./pdfBelege");
  const { renderBelegPdf } = await import("./pdf");
  const { beleg, dateiname } = await ladeRechnungsBeleg(id);
  const pdf = await renderBelegPdf(beleg, await ladeDesign());
  const prefix = r.status === "proforma" || r.typ === "proforma" ? "Proforma" : "Rechnung";
  return c.json({ ok: true, dateiname: `${prefix}-${dateiname}.pdf`, base64: pdf.toString("base64"), mime: "application/pdf" });
});

app.post("/rechnung/:id/versenden", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id), with: { items: true, bankAccount: true } });
  if (!r) return c.json({ fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status === "entwurf") return c.json({ fehler: "Rechnung ist noch Entwurf — erst finalisieren (bewusst nur per Hand oder späterer Freigabe-Stufe)." }, 409);

  const kundeRow = await kundeFinden(r.customerId);
  const empfaenger = String(body.empfaenger ?? kundeRow?.email ?? "").trim();
  if (!empfaenger) return c.json({ fehler: "Keine Empfänger-Adresse (empfaenger angeben oder beim Kunden hinterlegen)." }, 400);
  const erlaubnis = await versandErlaubt(c, [empfaenger]);
  if (!erlaubnis.ok) {
    return c.json(
      { fehler: "Versand gesperrt: weder Stufe „vollautomatik“ noch Token-Freigabeliste deckt den Empfänger ab. Alternative: GET /rechnung/:id/pdf + POST /mail/entwurf (Mensch-Review)." },
      403,
    );
  }

  const { ladeRechnungsBeleg } = await import("./pdfBelege");
  const { renderBelegPdf } = await import("./pdf");
  const { ladeSmtp } = await import("./lib/smtp");
  const { archiviereGesendeteMail } = await import("./lib/mailVersand");
  const { ladeDesign, ladeFirmaLive } = await import("./pdfBelege");
  const { mailLog } = await import("@db/schema");

  const { beleg, dateiname } = await ladeRechnungsBeleg(id);
  const pdf = await renderBelegPdf(beleg, await ladeDesign());
  const betreff = String(body.betreff ?? `Rechnung ${r.nummer ?? id}`);
  const text = String(body.text ?? `Anbei Ihre Rechnung ${r.nummer ?? id} als PDF.`);
  const { transporter, absender } = await ladeSmtp();

  let erfolg = true;
  let fehler: string | null = null;
  let messageId: string | undefined;
  const mailDaten = {
    from: `"${absender}" <${(await ladeFirmaLive()).email ?? absender}>`,
    to: empfaenger,
    subject: betreff,
    text,
    attachments: [{ filename: `Rechnung ${dateiname}.pdf`, content: pdf, contentType: "application/pdf" }],
  };
  try {
    const gesendet = await transporter.sendMail(mailDaten);
    messageId = gesendet.messageId;
  } catch (e) {
    erfolg = false;
    fehler = e instanceof Error ? e.message : String(e);
  }
  if (erfolg) {
    const ablage = await archiviereGesendeteMail({
      mailDaten,
      messageId,
      anhaenge: [{ dateiname: `Rechnung ${dateiname}.pdf`, base64: pdf.toString("base64"), mime: "application/pdf" }],
    });
    if (ablage.warnung) fehler = ablage.warnung;
  }
  await db.insert(mailLog).values({ belegArt: "invoice", belegId: id, empfaenger, betreff, erfolg, fehler });
  await audit("rechnung_versendet", { id, empfaenger, erfolg, fehler });
  if (!erfolg) return c.json({ fehler: `Versand fehlgeschlagen: ${fehler}` }, 502);
  return c.json({ ok: true, empfaenger, warnung: fehler ?? null });
});

// ── Kategorien (Kontierung/DATEV) ──────────────────────────────────────────
app.get("/kategorien", async (c) => {
  const { kategorien } = await import("@db/schema");
  const rows = await getDb().select().from(kategorien);
  return c.json({
    anzahl: rows.length,
    kategorien: rows.map((k) => ({ id: k.id, name: k.name, konto: k.konto, ustSatz: k.ustSatz, typ: k.typ })),
  });
});

app.post("/kategorie", async (c) => {
  const body = await bodyLesen(c);
  const name = String(body.name ?? "").trim();
  if (!name) return c.json({ ok: false, fehler: "name fehlt." }, 400);
  const { kategorien } = await import("@db/schema");
  const db = getDb();
  const maxSort = (await db.query.kategorien.findFirst({ orderBy: (k, { desc: d }) => d(k.sortierung) }))?.sortierung ?? 0;
  const [{ id }] = await db
    .insert(kategorien)
    .values({
      name,
      konto: body.konto ? String(body.konto) : null,
      ustSatz: [19, 7, 0].includes(Number(body.ustSatz)) ? Number(body.ustSatz) : 19,
      typ: body.typ === "einnahme" ? "einnahme" : "ausgabe",
      sortierung: maxSort + 1,
    })
    .$returningId();
  await audit("kategorie_angelegt", { id, name });
  return c.json({ ok: true, id, name });
});

app.patch("/kategorie/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { kategorien } = await import("@db/schema");
  const db = getDb();
  const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, id) });
  if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = String(body.name).trim();
  if (body.konto !== undefined) patch.konto = body.konto === null || body.konto === "" ? null : String(body.konto);
  if (body.ustSatz !== undefined) patch.ustSatz = Number(body.ustSatz);
  if (body.typ !== undefined) patch.typ = body.typ === "einnahme" ? "einnahme" : "ausgabe";
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "Nichts zu ändern (name/konto/ustSatz/typ)." }, 400);
  await db.update(kategorien).set(patch).where(eq(kategorien.id, id));
  await audit("kategorie_geaendert", { id, ...patch });
  return c.json({ ok: true, id });
});

app.delete("/kategorie/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { kategorien, bankTransaktionen } = await import("@db/schema");
  const db = getDb();
  const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, id) });
  if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
  const genutzt = await db.query.bankTransaktionen.findFirst({
    where: eq(bankTransaktionen.kategorieId, id),
    columns: { id: true },
  });
  if (genutzt) return c.json({ ok: false, fehler: "Kategorie ist Bankbuchungen zugeordnet — erst umkategorisieren." }, 409);
  await db.delete(kategorien).where(eq(kategorien.id, id));
  await audit("kategorie_geloescht", { id, name: kat.name });
  return c.json({ ok: true, geloescht: id });
});

// ── Buchung kategorisieren (einzeln + Massen) ──────────────────────────────
app.post("/bankbuchung/:id/kategorie", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const kategorieId = Number(body.kategorieId);
  if (!kategorieId) return c.json({ ok: false, fehler: "kategorieId fehlt." }, 400);
  const { bankTransaktionen, kategorien } = await import("@db/schema");
  const db = getDb();
  const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Buchung nicht gefunden." }, 404);
  const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, kategorieId) });
  if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
  await db
    .update(bankTransaktionen)
    .set({
      kategorieId,
      ...(body.notiz ? { bemerkung: String(body.notiz).slice(0, 500) } : {}),
    })
    .where(eq(bankTransaktionen.id, id));
  await audit("buchung_kategorisiert", { id, kategorieId, kategorie: kat.name });
  return c.json({ ok: true, id, kategorie: kat.name });
});

app.post("/bankbuchungen/kategorisieren", async (c) => {
  const body = await bodyLesen(c);
  const zuordnungen = Array.isArray(body.zuordnungen) ? body.zuordnungen : [];
  if (zuordnungen.length === 0) return c.json({ ok: false, fehler: "zuordnungen fehlt: [{bankbuchungId, kategorieId, notiz?}]" }, 400);
  const { zuordneKategorieIntern } = await import("./bankTransaktionenRouter");
  let ok = 0;
  const fehler: string[] = [];
  for (const z of zuordnungen as Record<string, unknown>[]) {
    try {
      await zuordneKategorieIntern(Number(z.bankbuchungId), Number(z.kategorieId), z.notiz ? String(z.notiz) : null);
      ok++;
    } catch (e) {
      fehler.push(`#${String(z.bankbuchungId)}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  await audit("buchungen_kategorisiert", { ok, fehler: fehler.length });
  return c.json({ ok: true, kategorisiert: ok, fehler });
});

// ── Regel-Engine: Muster → Kategorie ───────────────────────────────────────
app.get("/kategorie-regeln", async (c) => {
  const { bankRegeln, kategorien } = await import("@db/schema");
  const { asc } = await import("drizzle-orm");
  const rows = await getDb()
    .select({ r: bankRegeln, kategorieName: kategorien.name })
    .from(bankRegeln)
    .leftJoin(kategorien, eq(bankRegeln.kategorieId, kategorien.id))
    .orderBy(asc(bankRegeln.prio));
  return c.json({ regeln: rows.map((r) => ({ ...r.r, kategorieName: r.kategorieName })) });
});

app.post("/kategorie-regel", async (c) => {
  const body = await bodyLesen(c);
  const kategorieId = Number(body.kategorieId);
  const pattern = String(body.pattern ?? "").trim();
  if (!kategorieId || !pattern) return c.json({ ok: false, fehler: "kategorieId + pattern nötig (pattern: Text oder A|B|C)." }, 400);
  const { bankRegeln, kategorien } = await import("@db/schema");
  const db = getDb();
  const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, kategorieId) });
  if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
  const [{ id }] = await db
    .insert(bankRegeln)
    .values({
      kategorieId,
      pattern,
      feld: body.feld === "zweck" ? "zweck" : "name",
      prio: Math.max(1, Math.min(999, Number(body.prio ?? 10))),
    })
    .$returningId();
  await audit("kategorie_regel_angelegt", { id, kategorieId, pattern });
  return c.json({ ok: true, id });
});

app.delete("/kategorie-regel/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { bankRegeln } = await import("@db/schema");
  await getDb().delete(bankRegeln).where(eq(bankRegeln.id, id));
  await audit("kategorie_regel_geloescht", { id });
  return c.json({ ok: true, geloescht: id });
});

app.post("/bankbuchungen/auto-kategorisieren", async (c) => {
  const { wendeBankRegelnAn } = await import("./bankTransaktionenRouter");
  const ergebnis = await wendeBankRegelnAn();
  await audit("auto_kategorisieren", ergebnis);
  return c.json({ ok: true, ...ergebnis });
});

// ── Belegkette: Eingangsbelege anlegen/lesen, mit Bank-Verknüpfung ─────────
app.get("/belege", async (c) => {
  const { incomingInvoices, kategorien } = await import("@db/schema");
  const { and, desc, isNull, like, or, sql } = await import("drizzle-orm");
  const { ladeSynonymKarte, agentLieferant } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  // q durchsucht Lieferant, Nummer UND den persistenten OCR-Text (v1.20.2)
  const q = c.req.query("q")?.trim();
  // v1.21.13 (#95): Restlisten-Filter — ohneBetrag (brutto 0/leer) und unkontiert
  const ohneBetrag = c.req.query("ohneBetrag") === "1";
  const unkontiert = c.req.query("unkontiert") === "1";
  const bedingungen = [];
  if (q) {
    bedingungen.push(or(
      like(incomingInvoices.lieferantName, `%${q}%`),
      like(incomingInvoices.nummer, `%${q}%`),
      like(incomingInvoices.ocrText, `%${q}%`),
    ));
  }
  if (ohneBetrag) bedingungen.push(or(isNull(incomingInvoices.brutto), sql`${incomingInvoices.brutto} = 0`));
  if (unkontiert) bedingungen.push(or(isNull(incomingInvoices.konto), eq(incomingInvoices.konto, "")));
  const filter = bedingungen.length > 0 ? and(...bedingungen) : undefined;
  const rows = await getDb()
    .select({ e: incomingInvoices, kategorieName: kategorien.name })
    .from(incomingInvoices)
    .leftJoin(kategorien, eq(incomingInvoices.kategorieId, kategorien.id))
    .where(filter)
    .orderBy(desc(incomingInvoices.createdAt))
    .limit(200);
  return c.json({
    anzahl: rows.length,
    belege: rows.map((r) => ({
      id: r.e.id, lieferant: agentLieferant(karte, r.e.lieferantName), nummer: r.e.nummer,
      rechnungsdatum: r.e.rechnungsdatum, netto: Number(r.e.netto),
      ust: Number(r.e.ust), brutto: Number(r.e.brutto),
      konto: r.e.konto, kategorieId: r.e.kategorieId, kategorieName: r.kategorieName,
      bezahltAm: r.e.bezahltAm,
      // v1.21.4 (Bus #177): Teilzahlungsstand + offener Rest
      bezahltBetrag: Number(r.e.bezahltBetrag),
      offen: Math.max(0, Math.round((Number(r.e.brutto) - Number(r.e.bezahltBetrag)) * 100) / 100),
      hatDatei: Boolean(r.e.belegBase64),
    })),
  });
});

app.post("/beleg", async (c) => {
  const body = await bodyLesen(c);
  const lieferant = String(body.lieferant ?? "").trim();
  const datum = String(body.datum ?? "");
  if (!lieferant) return c.json({ ok: false, fehler: "lieferant fehlt." }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return c.json({ ok: false, fehler: "datum im Format JJJJ-MM-TT nötig." }, 400);

  const brutto = Number(body.brutto);
  if (!Number.isFinite(brutto) || brutto === 0) return c.json({ ok: false, fehler: "brutto (Zahl, negativ wird intern als Ausgabe behandelt — hier positiv) fehlt." }, 400);
  const ustSatz = Number(body.ustSatz ?? 19);
  const netto = body.netto !== undefined ? Number(body.netto) : Math.round((brutto / (1 + ustSatz / 100)) * 100) / 100;
  const ust = Math.round((brutto - netto) * 100) / 100;
  // v1.19: Typ (Gutschrift) + Fremdwährung
  const typ = body.typ === "gutschrift" ? "gutschrift" : "rechnung";
  const waehrung = body.waehrung ? String(body.waehrung).toUpperCase().slice(0, 3) : "EUR";
  const betragBank = body.betragBank !== undefined && Number.isFinite(Number(body.betragBank)) ? Number(body.betragBank).toFixed(2) : null;

  const db = getDb();
  const { incomingInvoices, kategorien, companySettings } = await import("@db/schema");

  // Konto: explizit > Kategorie > Standard-Aufwandskonto
  let konto = body.konto ? String(body.konto) : null;
  let kategorieId: number | null = null;
  if (body.kategorieId) {
    const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, Number(body.kategorieId)) });
    if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
    kategorieId = kat.id;
    if (!konto && kat.konto) konto = kat.konto;
  }
  if (!konto) {
    const s = await db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) });
    konto = s?.aufwandskontoDefault ?? (s?.datevKontenrahmen === "SKR04" ? "6305" : "4900");
  }

  const nummer = String(body.nummer ?? `BELEG-${datum.replaceAll("-", "")}-${Math.random().toString(36).slice(2, 8)}`);
  const [{ id }] = await db
    .insert(incomingInvoices)
    .values({
      lieferantName: lieferant,
      lieferantKennung: body.lieferantKennung ? String(body.lieferantKennung) : null,
      nummer,
      rechnungsdatum: datum,
      faelligkeitsdatum: body.faelligkeitsdatum ? String(body.faelligkeitsdatum) : null,
      netto: netto.toFixed(2),
      ust: ust.toFixed(2),
      brutto: brutto.toFixed(2),
      typ,
      waehrung,
      betragBank,
      konto,
      gegenkonto: null,
      kategorieId,
      belegBase64: body.belegBase64 ? String(body.belegBase64) : null,
      belegMime: body.belegMime ? String(body.belegMime) : null,
      bemerkung: body.bemerkung ? String(body.bemerkung) : "Per Agent-API (Kimi Claw) angelegt",
    })
    .$returningId();

  // Optional: direkt mit Bankbuchung verknüpfen (Beleg = bezahlt markiert)
  let verknuepft: number | null = null;
  if (body.bankbuchungId) {
    const { zuordneIntern } = await import("./bankTransaktionenRouter");
    try {
      await zuordneIntern(Number(body.bankbuchungId), "eingang", id);
      verknuepft = Number(body.bankbuchungId);
    } catch (e) {
      await audit("beleg_angelegt_verknuepfung_fehlgeschlagen", { id, bankbuchungId: body.bankbuchungId, fehler: e instanceof Error ? e.message : String(e) });
      return c.json({ ok: true, id, nummer, verknuepft: null, hinweis: `Beleg angelegt, Bank-Verknüpfung fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  await audit("beleg_angelegt", { id, lieferant, brutto, kategorieId, verknuepft });
  return c.json({ ok: true, id, nummer, lieferant, brutto: brutto.toFixed(2), konto, kategorieId, verknuepft });
});

app.get("/beleg/:id/datei", async (c) => {
  const id = Number(c.req.param("id"));
  const { incomingInvoices } = await import("@db/schema");
  const e = await getDb().query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!e) return c.json({ ok: false, fehler: "Beleg nicht gefunden." }, 404);
  if (!e.belegBase64) return c.json({ ok: false, fehler: "Kein Beleg-Dokument hinterlegt." }, 404);
  return c.json({ ok: true, mime: e.belegMime ?? "application/octet-stream", base64: e.belegBase64 });
});

// ── Banking-Cleanup: Löschen, Import, Historie, Status ─────────────────────
app.delete("/bankbuchung/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { bankTransaktionen } = await import("@db/schema");
  const db = getDb();
  const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Buchung nicht gefunden." }, 404);
  if (t.status === "zugeordnet" || t.invoiceId || t.incomingInvoiceId) {
    return c.json({ ok: false, fehler: "Zugeordnete/verbuchte Buchungen bleiben unangetastet (GoBD) — erst Zuordnung lösen." }, 409);
  }
  await db.delete(bankTransaktionen).where(eq(bankTransaktionen.id, id));
  await audit("buchung_geloescht", { id, name: t.name, betrag: t.betrag });
  return c.json({ ok: true, geloescht: id });
});

app.post("/bankbuchungen/loeschen", async (c) => {
  const body = await bodyLesen(c);
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite) : [];
  if (ids.length === 0) return c.json({ ok: false, fehler: "ids fehlt: [1,2,3]" }, 400);
  const { bankTransaktionen } = await import("@db/schema");
  const db = getDb();
  let geloescht = 0;
  const uebersprungen: number[] = [];
  for (const id of ids) {
    const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
    if (!t || t.status === "zugeordnet" || t.invoiceId || t.incomingInvoiceId) {
      uebersprungen.push(id);
      continue;
    }
    await db.delete(bankTransaktionen).where(eq(bankTransaktionen.id, id));
    geloescht++;
  }
  await audit("buchungen_geloescht", { geloescht, uebersprungen });
  return c.json({ ok: true, geloescht, uebersprungen });
});

app.post("/bankbuchung/:id/status", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const status = String(body.status ?? "");
  if (!["offen", "ignoriert"].includes(status)) return c.json({ ok: false, fehler: "status: offen|ignoriert" }, 400);
  const { bankTransaktionen } = await import("@db/schema");
  const db = getDb();
  const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Buchung nicht gefunden." }, 404);
  if (t.status === "zugeordnet") return c.json({ ok: false, fehler: "Zugeordnete Buchung — erst Zuordnung lösen." }, 409);
  await db
    .update(bankTransaktionen)
    .set({ status: status as "offen" | "ignoriert" })
    .where(eq(bankTransaktionen.id, id));
  await audit("buchung_status", { id, status });
  return c.json({ ok: true, id, status });
});

// ── Buchung bearbeiten (Text-Felder; Beträge bleiben unverändert) ──────────
app.put("/bankbuchung/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { bankTransaktionen } = await import("@db/schema");
  const db = getDb();
  const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Buchung nicht gefunden." }, 404);
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = String(body.name).slice(0, 255);
  if (body.zweck !== undefined) patch.zweck = body.zweck === null ? null : String(body.zweck);
  if (body.bemerkung !== undefined) patch.bemerkung = body.bemerkung === null ? null : String(body.bemerkung).slice(0, 500);
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "Nichts zu ändern (name/zweck/bemerkung)." }, 400);
  await db.update(bankTransaktionen).set(patch).where(eq(bankTransaktionen.id, id));
  await audit("buchung_bearbeitet", { id, ...patch });
  return c.json({ ok: true, id });
});

// ── Buchung splitten (Teilbeträge einzeln zuordnen/kategorisieren) ─────────
app.post("/bankbuchung/:id/split", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const teile = Array.isArray(body.teile) ? body.teile : [];
  if (teile.length < 2) return c.json({ ok: false, fehler: "teile fehlt (mindestens 2): [{betrag, kategorieId?, name?, bemerkung?}]" }, 400);
  const { bankTransaktionen, kategorien } = await import("@db/schema");
  const { createHash } = await import("node:crypto");
  const db = getDb();
  const t = await db.query.bankTransaktionen.findFirst({ where: eq(bankTransaktionen.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Buchung nicht gefunden." }, 404);
  if (t.status === "zugeordnet") return c.json({ ok: false, fehler: "Zugeordnete Buchung — erst Zuordnung lösen, dann splitten." }, 409);

  const summeTeile = teile.reduce((a: number, x: Record<string, unknown>) => a + Number(x.betrag ?? 0), 0);
  const original = Number(t.betrag);
  if (Math.abs(summeTeile - original) > 0.005) {
    return c.json({ ok: false, fehler: `Teilsumme ${summeTeile.toFixed(2)} ≠ Buchungsbetrag ${original.toFixed(2)} — Teile müssen die Summe exakt decken.` }, 400);
  }
  // Kategorien validieren
  for (const x of teile as Record<string, unknown>[]) {
    if (x.kategorieId) {
      const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, Number(x.kategorieId)) });
      if (!kat) return c.json({ ok: false, fehler: `Kategorie ${String(x.kategorieId)} nicht gefunden.` }, 404);
    }
  }

  const neueIds: number[] = [];
  for (const [i, x] of (teile as Record<string, unknown>[]).entries()) {
    const betrag = Number(x.betrag);
    const name = x.name ? String(x.name).slice(0, 255) : `${t.name} (Teil ${i + 1}/${teile.length})`;
    const hash = createHash("sha256")
      .update(`${t.bankAccountId}|split|${id}|${i}|${betrag.toFixed(2)}`)
      .digest("hex")
      .slice(0, 32);
    const [{ id: neuId }] = await db
      .insert(bankTransaktionen)
      .values({
        bankAccountId: t.bankAccountId,
        importId: t.importId,
        datum: t.datum,
        name,
        zweck: t.zweck,
        betrag: betrag.toFixed(2),
        gebuehr: null,
        saldoNach: null,
        hash,
        kategorieId: x.kategorieId ? Number(x.kategorieId) : t.kategorieId,
        bemerkung: x.bemerkung ? String(x.bemerkung).slice(0, 500) : `Split aus #${id}`,
        status: "offen",
      })
      .$returningId();
    neueIds.push(neuId);
  }
  // Original bleibt als ignoriertes Archiv erhalten (Nachvollziehbarkeit)
  await db
    .update(bankTransaktionen)
    .set({ status: "ignoriert", bemerkung: `Gesplittet in ${teile.length} Teile (${neueIds.join(", ")})` })
    .where(eq(bankTransaktionen.id, id));
  await audit("buchung_gesplittet", { id, teile: neueIds });
  return c.json({ ok: true, originalIgnoriert: id, teile: neueIds });
});

// ── Beleg: Datei nachträglich hochladen ─────────────────────────────────────
app.post("/beleg/:id/upload", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { incomingInvoices } = await import("@db/schema");
  const db = getDb();
  const e = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!e) return c.json({ ok: false, fehler: "Beleg nicht gefunden." }, 404);
  if (!body.belegBase64) return c.json({ ok: false, fehler: "belegBase64 fehlt." }, 400);
  await db
    .update(incomingInvoices)
    .set({
      belegBase64: String(body.belegBase64),
      belegMime: body.belegMime ? String(body.belegMime) : "application/pdf",
    })
    .where(eq(incomingInvoices.id, id));
  await audit("beleg_upload", { id });
  return c.json({ ok: true, id, mime: body.belegMime ?? "application/pdf" });
});

/**
 * Teilzahlung auf einen Eingangsbeleg buchen (Bus #177) — analog /rechnung/:id/zahlung.
 * betrag optional (Default: voller Rest). bezahltAm wird gesetzt, sobald der
 * bezahlte Betrag das Brutto erreicht, und bei Teilzahlung wieder entfernt.
 * Korrektur eines falsch gesetzten Stands: PATCH /beleg/:id.
 */
app.post("/beleg/:id/zahlung", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c).catch(() => ({} as Record<string, unknown>));
  const db = getDb();
  const { incomingInvoices } = await import("@db/schema");
  const r = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Beleg nicht gefunden." }, 404);
  const brutto = Number(r.brutto);
  // Legacy-Sicherung: bezahltAm ohne bezahltBetrag (vor v1.21.4) = voll bezahlt
  const bisher = Math.max(Number(r.bezahltBetrag ?? 0), r.bezahltAm ? brutto : 0);
  const offen = Math.round((brutto - bisher) * 100) / 100;
  if (offen <= 0.004) {
    return c.json({ ok: false, fehler: `Beleg ${r.nummer} ist bereits vollständig bezahlt — Korrektur per PATCH /beleg/${id} (bezahltBetrag/bezahltAm).` }, 409);
  }
  const betrag = body.betrag !== undefined ? Number(body.betrag) : offen;
  if (!Number.isFinite(betrag) || betrag <= 0) {
    return c.json({ ok: false, fehler: "betrag (positive Zahl) fehlt oder ungültig." }, 400);
  }
  const datum = body.datum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.datum)) ? String(body.datum) : heute();
  const verbucht = Math.min(betrag, offen);
  const neu = Math.round((bisher + verbucht) * 100) / 100;
  const voll = neu + 0.004 >= brutto;
  await db
    .update(incomingInvoices)
    .set({ bezahltBetrag: neu.toFixed(2), bezahltAm: voll ? datum : null })
    .where(eq(incomingInvoices.id, id));
  await audit("beleg_zahlung", { id, betrag: verbucht, datum, voll });
  return c.json({
    ok: true, id, zugebucht: verbucht, bezahltBetrag: neu,
    offen: Math.max(0, Math.round((brutto - neu) * 100) / 100),
    bezahltAm: voll ? datum : null,
  });
});

/**
 * Zahlungsstand eines Eingangsbelegs korrigieren (Bus #177): bezahltBetrag und/oder
 * bezahltAm explizit setzen — für Fälle wie „als bezahlt markiert, aber nur Teil
 * überwiesen". Konsistenz-Regel: erreicht bezahltBetrag das Brutto, wird bezahltAm
 * gesetzt (Default heute); liegt er darunter, wird bezahltAm entfernt.
 * Nebenbei korrigierbar: bemerkung, kategorieId, konto, gegenkonto, faelligkeitsdatum.
 */
app.patch("/beleg/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c).catch(() => ({} as Record<string, unknown>));
  const db = getDb();
  const { incomingInvoices } = await import("@db/schema");
  const r = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Beleg nicht gefunden." }, 404);

  // v1.21.13: Leer-Body sofort ablehnen — die Konsistenzlogik unten darf NIE
  // allein durch einen bereits bezahlten Bestand ein Update auslösen (ok:true ohne Änderung)
  const FELDER = ["bezahltBetrag", "bezahltAm", "bemerkung", "kategorieId", "konto", "gegenkonto",
    "faelligkeitsdatum", "brutto", "netto", "ust", "lieferantName", "lieferant_name", "nummer"];
  if (!FELDER.some((f) => body[f] !== undefined)) {
    return c.json({ ok: false, fehler: `Keine änderbaren Felder übergeben. Erlaubt: ${FELDER.join(", ")}` }, 400);
  }

  // GoBD-Guard (#95): Beträge/Lieferant/Nummer nur solange der Beleg weder
  // freigegeben noch als bezahlt markiert ist — danach nur noch per Gegenbeleg
  const mengenAenderung = ["brutto", "netto", "ust", "lieferantName", "lieferant_name", "nummer"]
    .some((f) => body[f] !== undefined);
  if (mengenAenderung) {
    if (r.freigabe === "freigegeben") {
      return c.json({ ok: false, fehler: `Beleg ${r.nummer} ist freigegeben — Beträge/Lieferant/Nummer sind GoBD-gesperrt. Korrektur per Gegenbeleg (POST /beleg mit typ: "gutschrift").` }, 409);
    }
    if (r.bezahltAm) {
      return c.json({ ok: false, fehler: `Beleg ${r.nummer} ist als bezahlt markiert — erst Zahlungsstand korrigieren (bezahltBetrag/bezahltAm), danach Beträge ändern ODER Gegenbeleg.` }, 409);
    }
  }

  const set: Record<string, unknown> = {};
  const brutto = Number(r.brutto);
  let neuBetrag = Math.max(Number(r.bezahltBetrag ?? 0), r.bezahltAm ? brutto : 0);

  if (body.bezahltBetrag !== undefined) {
    const b = Number(body.bezahltBetrag);
    if (!Number.isFinite(b) || b < 0 || b > brutto + 0.004) {
      return c.json({ ok: false, fehler: `bezahltBetrag muss zwischen 0 und brutto (${brutto.toFixed(2)}) liegen.` }, 400);
    }
    neuBetrag = Math.round(b * 100) / 100;
    set.bezahltBetrag = neuBetrag.toFixed(2);
  }
  if (body.bezahltAm !== undefined) {
    if (body.bezahltAm === null || body.bezahltAm === "") {
      set.bezahltAm = null;
      // explizites Zurücksetzen ohne Betragsangabe = komplett unbezahlt
      if (body.bezahltBetrag === undefined) { neuBetrag = 0; set.bezahltBetrag = "0.00"; }
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(String(body.bezahltAm))) {
      set.bezahltAm = String(body.bezahltAm);
      // nur Datum ohne Betragsangabe = voll bezahlt (wie das bisherige „als bezahlt markieren")
      if (body.bezahltBetrag === undefined) { neuBetrag = brutto; set.bezahltBetrag = brutto.toFixed(2); }
    } else {
      return c.json({ ok: false, fehler: "bezahltAm im Format JJJJ-MM-TT oder null." }, 400);
    }
  }
  // Konsistenz zwischen Betrag und Datum erzwingen
  const voll = neuBetrag + 0.004 >= brutto;
  if (!voll && set.bezahltAm) {
    return c.json({ ok: false, fehler: `Widerspruch: bezahltAm gesetzt, aber bezahltBetrag (${neuBetrag.toFixed(2)}) < brutto (${brutto.toFixed(2)}). Teilzahlung trägt kein bezahltAm.` }, 400);
  }
  if (voll && set.bezahltAm === undefined) {
    set.bezahltAm = r.bezahltAm ?? heute();
  }
  if (!voll && set.bezahltAm === undefined && r.bezahltAm) {
    set.bezahltAm = null; // Teilzahlung → bisheriges „bezahlt am" aufheben
  }

  for (const feld of ["bemerkung", "konto", "gegenkonto"] as const) {
    if (body[feld] !== undefined) set[feld] = body[feld] === null ? null : String(body[feld]).slice(0, feld === "bemerkung" ? 60000 : 10);
  }
  if (body.kategorieId !== undefined) {
    if (body.kategorieId === null) set.kategorieId = null;
    else {
      const { kategorien } = await import("@db/schema");
      const kat = await db.query.kategorien.findFirst({ where: eq(kategorien.id, Number(body.kategorieId)) });
      if (!kat) return c.json({ ok: false, fehler: "Kategorie nicht gefunden." }, 404);
      set.kategorieId = kat.id;
    }
  }
  if (body.faelligkeitsdatum !== undefined) {
    if (body.faelligkeitsdatum === null) set.faelligkeitsdatum = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(String(body.faelligkeitsdatum))) set.faelligkeitsdatum = String(body.faelligkeitsdatum);
    else return c.json({ ok: false, fehler: "faelligkeitsdatum im Format JJJJ-MM-TT oder null." }, 400);
  }

  // ── #95: Beträge (brutto/netto/ust) mit Konsistenzregeln ──
  const hatBrutto = body.brutto !== undefined;
  const hatNetto = body.netto !== undefined;
  const hatUst = body.ust !== undefined;
  if (hatBrutto || hatNetto || hatUst) {
    const b = hatBrutto ? Number(body.brutto) : brutto;
    const n0 = hatNetto ? Number(body.netto) : null;
    const u0 = hatUst ? Number(body.ust) : null;
    if (!Number.isFinite(b) || b < 0 || (n0 !== null && !Number.isFinite(n0)) || (u0 !== null && !Number.isFinite(u0))) {
      return c.json({ ok: false, fehler: "brutto/netto/ust müssen Zahlen sein (brutto ≥ 0)." }, 400);
    }
    let netto: number, ust: number;
    if (n0 !== null && u0 !== null) {
      netto = n0; ust = u0;
      if (Math.abs(netto + ust - b) > 0.02) {
        return c.json({ ok: false, fehler: `Konsistenz: netto (${netto.toFixed(2)}) + ust (${ust.toFixed(2)}) muss brutto (${b.toFixed(2)}) ergeben (Differenz ${Math.abs(netto + ust - b).toFixed(2)}).` }, 400);
      }
    } else if (n0 !== null) {
      netto = n0; ust = Math.round((b - netto) * 100) / 100;
      if (ust < 0) return c.json({ ok: false, fehler: "netto darf nicht größer als brutto sein." }, 400);
    } else if (u0 !== null) {
      ust = u0; netto = Math.round((b - ust) * 100) / 100;
      if (netto < 0) return c.json({ ok: false, fehler: "ust darf nicht größer als brutto sein." }, 400);
    } else {
      // nur brutto: Netto über den bisherigen Steuersatz des Belegs (Default 19 %)
      const satz = Number(r.netto) > 0 ? Number(r.ust) / Number(r.netto) : 0.19;
      netto = Math.round((b / (1 + satz)) * 100) / 100;
      ust = Math.round((b - netto) * 100) / 100;
    }
    set.brutto = b.toFixed(2);
    set.netto = netto.toFixed(2);
    set.ust = ust.toFixed(2);
  }

  // ── #95: Lieferant + Nummer (Duplikat-Schutz der Unique-Kombination) ──
  const neuerLieferant = body.lieferantName !== undefined ? String(body.lieferantName).trim()
    : body.lieferant_name !== undefined ? String(body.lieferant_name).trim() : null;
  if (neuerLieferant !== null && !neuerLieferant) {
    return c.json({ ok: false, fehler: "lieferantName darf nicht leer sein." }, 400);
  }
  if (neuerLieferant) set.lieferantName = neuerLieferant;
  if (body.nummer !== undefined) {
    const nr = String(body.nummer).trim();
    if (!nr) return c.json({ ok: false, fehler: "nummer darf nicht leer sein." }, 400);
    const { and } = await import("drizzle-orm");
    const dup = await db.query.incomingInvoices.findFirst({
      where: and(eq(incomingInvoices.lieferantName, neuerLieferant ?? r.lieferantName), eq(incomingInvoices.nummer, nr)),
    });
    if (dup && dup.id !== id) {
      return c.json({ ok: false, fehler: `Kombination Lieferant + Nummer existiert bereits (Beleg #${dup.id}).` }, 409);
    }
    set.nummer = nr;
  }

  if (Object.keys(set).length === 0) return c.json({ ok: false, fehler: "Keine änderbaren Felder übergeben (bezahltBetrag, bezahltAm, bemerkung, kategorieId, konto, gegenkonto, faelligkeitsdatum)." }, 400);
  await db.update(incomingInvoices).set(set).where(eq(incomingInvoices.id, id));
  await audit("beleg_korrigiert", { id, felder: Object.keys(set) });
  const frisch = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  return c.json({
    ok: true, id,
    bezahltBetrag: Number(frisch!.bezahltBetrag),
    bezahltAm: frisch!.bezahltAm,
    offen: Math.max(0, Math.round((Number(frisch!.brutto) - Number(frisch!.bezahltBetrag)) * 100) / 100),
    brutto: Number(frisch!.brutto), netto: Number(frisch!.netto), ust: Number(frisch!.ust),
    lieferantName: frisch!.lieferantName, nummer: frisch!.nummer,
  });
});

// ── Rechnung: Zahlung registrieren + Stornieren ────────────────────────────
app.post("/rechnung/:id/zahlung", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status === "entwurf") return c.json({ ok: false, fehler: "Entwurf — erst finalisieren." }, 409);
  // v1.21.11 (#199): Doppelbuchung sperren — ohne Cap konnte bezahltBetrag > brutto werden
  const brutto = Number(r.brutto);
  const offen = Math.round((brutto - Number(r.bezahltBetrag)) * 100) / 100;
  if (offen <= 0.004) {
    return c.json({
      ok: false,
      fehler: `Rechnung ${r.nummer ?? id} ist bereits vollständig bezahlt (bezahltBetrag ${Number(r.bezahltBetrag).toFixed(2)} bei brutto ${brutto.toFixed(2)}). Doppelbuchung verhindert — Zahlungsstand korrigieren per PATCH /rechnung/${id}/zahlungsstand.`,
    }, 409);
  }
  const gewuenscht = body.betrag ? Number(body.betrag) : offen;
  if (!Number.isFinite(gewuenscht) || gewuenscht <= 0) {
    return c.json({ ok: false, fehler: "betrag (positive Zahl) ungültig." }, 400);
  }
  const betrag = Math.min(gewuenscht, offen); // Cap: nie mehr als der Rest
  const datum = body.datum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.datum)) ? String(body.datum) : heute();
  await db
    .update(invoices)
    .set({
      bezahltBetrag: (Number(r.bezahltBetrag) + betrag).toFixed(2),
      bezahltAm: datum,
    })
    .where(eq(invoices.id, id));
  await audit("rechnung_zahlung", { id, betrag, datum });
  return c.json({ ok: true, id, zugebucht: betrag, datum, gekappt: betrag < gewuenscht });
});

/**
 * Zahlungsstand korrigieren (v1.21.11, Bus #199): expliziter Wert statt Aufaddieren —
 * für Fälle wie „bezahltBetrag = 2× brutto" durch frühere Doppelbuchung.
 * Erlaubt: 0 ≤ bezahltBetrag ≤ brutto. bezahltAm wird bei 0 entfernt, sonst beibehalten
 * bzw. per Feld gesetzt.
 */
app.patch("/rechnung/:id/zahlungsstand", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (body.bezahltBetrag === undefined) return c.json({ ok: false, fehler: "bezahltBetrag (Zahl) erforderlich." }, 400);
  const b = Number(body.bezahltBetrag);
  const brutto = Number(r.brutto);
  if (!Number.isFinite(b) || b < 0 || b > brutto + 0.004) {
    return c.json({ ok: false, fehler: `bezahltBetrag muss zwischen 0 und brutto (${brutto.toFixed(2)}) liegen — aktuell ${Number(r.bezahltBetrag).toFixed(2)}.` }, 400);
  }
  const patch: Record<string, unknown> = { bezahltBetrag: b.toFixed(2) };
  if (b <= 0.004) patch.bezahltAm = null;
  else if (body.bezahltAm && /^\d{4}-\d{2}-\d{2}$/.test(String(body.bezahltAm))) patch.bezahltAm = String(body.bezahltAm);
  else if (!r.bezahltAm) patch.bezahltAm = heute();
  await db.update(invoices).set(patch).where(eq(invoices.id, id));
  await audit("rechnung_zahlungsstand_korrigiert", { id, vorher: Number(r.bezahltBetrag), nachher: b });
  return c.json({
    ok: true, id,
    bezahltBetrag: b,
    bezahltAm: patch.bezahltAm !== undefined ? patch.bezahltAm : r.bezahltAm,
    offen: Math.max(0, Math.round((brutto - b) * 100) / 100),
  });
});

/**
 * Gutschrift als ENTWURF aus einer finalisierten Rechnung (Teil oder komplett,
 * freie Positionen). Der Mensch finalisiert in der UI (Nummernkreis + PDF).
 * GoBD-sicher: kein automatisches Finalisieren durch den Agenten.
 */
app.post("/rechnung/:id/gutschrift", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status === "entwurf") return c.json({ ok: false, fehler: "Rechnung ist noch Entwurf — erst finalisieren." }, 409);

  const positionen: { bezeichnung: string; menge: number; einzelpreis: number; ustSatz: number }[] = [];
  for (const p of (Array.isArray(body.positionen) ? body.positionen : []) as Record<string, unknown>[]) {
    const bez = String(p.bezeichnung ?? "").trim();
    const preis = Number(p.einzelpreis);
    if (!bez || !Number.isFinite(preis)) {
      return c.json({ ok: false, fehler: "Jede Position braucht bezeichnung + einzelpreis (Zahl)." }, 400);
    }
    positionen.push({
      bezeichnung: bez.slice(0, 500),
      menge: Number.isFinite(Number(p.menge)) && Number(p.menge) > 0 ? Number(p.menge) : 1,
      einzelpreis: preis,
      ustSatz: [0, 7, 19].includes(Number(p.ustSatz)) ? Number(p.ustSatz) : 19,
    });
  }
  if (positionen.length === 0) {
    return c.json({ ok: false, fehler: "positionen fehlt: [{bezeichnung, menge?, einzelpreis, ustSatz?}]." }, 400);
  }

  const { computeTotals, centToDecimal } = await import("@contracts/invoicing");
  const totals = computeTotals(positionen);
  const { creditNotes, creditNoteItems } = await import("@db/schema");
  const grund = [body.grund ? String(body.grund) : "", body.pdfNotiz ? String(body.pdfNotiz) : ""]
    .filter(Boolean).join(" — ").slice(0, 500) || null;
  const [{ id: gid }] = await db
    .insert(creditNotes)
    .values({
      invoiceId: r.id,
      datum: heute(),
      grund,
      bankAccountId: r.bankAccountId,
      kundeName: r.kundeName,
      kundeZusatz: r.kundeZusatz,
      kundeStrasse: r.kundeStrasse,
      kundePlz: r.kundePlz,
      kundeOrt: r.kundeOrt,
      kundeLand: r.kundeLand,
      netto: centToDecimal(totals.nettoCent),
      ust: centToDecimal(totals.ustCent),
      brutto: centToDecimal(totals.bruttoCent),
    })
    .$returningId();
  await db.insert(creditNoteItems).values(
    positionen.map((p, i) => ({
      creditNoteId: gid,
      position: i + 1,
      bezeichnung: p.bezeichnung,
      menge: p.menge.toFixed(3),
      einzelpreis: p.einzelpreis.toFixed(2),
      ustSatz: p.ustSatz,
    })),
  );
  await audit("gutschrift_entwurf", { gutschriftId: gid, rechnungId: id, positionen: positionen.length, brutto: centToDecimal(totals.bruttoCent) });
  return c.json({
    ok: true,
    id: gid,
    status: "entwurf",
    netto: centToDecimal(totals.nettoCent),
    ust: centToDecimal(totals.ustCent),
    brutto: centToDecimal(totals.bruttoCent),
    hinweis: "Entwurf liegt in der UI (Gutschriften) bereit — der Mensch finalisiert; Nummernkreis + PDF entstehen dann automatisch.",
  });
});

/** Alle Gutschriften (mit Rechnungsbezug; Kundennamen pseudonymisiert). */
app.get("/gutschriften", async (c) => {
  const { creditNotes, invoices } = await import("@db/schema");
  const { desc } = await import("drizzle-orm");
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const rows = await getDb()
    .select({ g: creditNotes, rechnungNummer: invoices.nummer })
    .from(creditNotes)
    .leftJoin(invoices, eq(creditNotes.invoiceId, invoices.id))
    .orderBy(desc(creditNotes.datum), desc(creditNotes.id))
    .limit(200);
  const kunden = await listeKunden(undefined, true);
  return c.json({
    anzahl: rows.length,
    gutschriften: rows.map((x) => ({
      id: x.g.id,
      nummer: x.g.nummer,
      status: x.g.status,
      datum: x.g.datum,
      rechnung: x.rechnungNummer,
      rechnungId: x.g.invoiceId,
      kunde: agentName(karte, kunden.find((k) => k.name === x.g.kundeName)?.id ?? 0, x.g.kundeName),
      netto: Number(x.g.netto),
      ust: Number(x.g.ust),
      brutto: Number(x.g.brutto),
      grund: x.g.grund,
    })),
  });
});

app.post("/rechnung/:id/stornieren", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id), with: { items: true } });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status !== "finalisiert") return c.json({ ok: false, fehler: "Nur finalisierte Rechnungen können storniert werden (GoBD: Gutschrift statt Löschung)." }, 409);
  // Storno = Gutschrift über die produktionserprobte Route
  const { creditNotes, creditNoteItems } = await import("@db/schema");
  const { nextNumber, formatCreditNoteNumber } = await import("./queries/invoicing");
  const nummer = await db.transaction(async (tx) => {
    // Exakt der UI-Fluss: Gutschrift mit positiven Werten, dann finalisieren
    const [{ id: gId }] = await tx
      .insert(creditNotes)
      .values({
        invoiceId: r.id,
        datum: heute(),
        grund: body.grund ? String(body.grund) : "Storno per Agent-API",
        bankAccountId: r.bankAccountId,
        kundeName: r.kundeName,
        kundeZusatz: r.kundeZusatz,
        kundeStrasse: r.kundeStrasse,
        kundePlz: r.kundePlz,
        kundeOrt: r.kundeOrt,
        kundeLand: r.kundeLand,
        netto: r.netto,
        ust: r.ust,
        brutto: r.brutto,
      })
      .$returningId();
    await tx.insert(creditNoteItems).values(
      r.items.map((it) => ({
        creditNoteId: gId,
        position: it.position,
        bezeichnung: it.bezeichnung,
        beschreibung: it.beschreibung,
        menge: it.menge,
        einheit: it.einheit,
        einzelpreis: it.einzelpreis,
        ustSatz: it.ustSatz,
      })),
    );
    // Finalisieren (Nummernkreis + Snapshot der Originalrechnung) + Storno-Status
    const n = await nextNumber(tx, "credit_note", 0);
    const nr = formatCreditNoteNumber(n);
    await tx
      .update(creditNotes)
      .set({ nummer: nr, status: "finalisiert", finalizedAt: new Date(), firmenSnapshot: r.firmenSnapshot })
      .where(eq(creditNotes.id, gId));
    await tx
      .update(invoices)
      .set({ status: "storniert" })
      .where(eq(invoices.id, id));
    return nr;
  });
  await audit("rechnung_storniert", { id, gutschrift: nummer });
  return c.json({ ok: true, storniert: id, gutschrift: nummer });
});

// ── Kunde lesen/aktualisieren ───────────────────────────────────────────────
app.get("/kunde/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const k = await kundeFinden(id);
  if (!k) return c.json({ ok: false, fehler: "Kunde nicht gefunden." }, 404);
  const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    id: k.id,
    name: agentName(karte, k.id, k.name),
    ...(karte.aktiv ? { ort: k.ort } : { zusatz: k.zusatz, strasse: k.strasse, plz: k.plz, ort: k.ort, email: k.email }),
    land: k.land,
    zahlungszielTage: k.zahlungszielTage,
  });
});

app.put("/kunde/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const k = await kundeFinden(id);
  if (!k) return c.json({ ok: false, fehler: "Kunde nicht gefunden." }, 404);
  const patch: KontaktEingabe = {};
  for (const feld of ["name", "zusatz", "strasse", "plz", "ort", "land", "email", "zahlungszielTage", "notizen", "debitornummer"] as const) {
    if (body[feld] !== undefined) Object.assign(patch, { [feld]: body[feld] });
  }
  // Bisheriger API-Alias: kundennummer entspricht der Debitornummer.
  if (body.kundennummer !== undefined) patch.debitornummer = body.kundennummer === null ? null : Number(body.kundennummer);
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "Nichts zu ändern." }, 400);
  await kundeSpeichern(patch, id);
  await audit("kunde_geaendert", { id, felder: Object.keys(patch) });
  return c.json({ ok: true, id });
});

// ── Statistik & UStVA ───────────────────────────────────────────────────────
app.get("/statistik/ausgaben", async (c) => {
  const jahr = c.req.query("jahr") ?? new Date().toISOString().slice(0, 4);
  const { incomingInvoices, kategorien } = await import("@db/schema");
  const { asc } = await import("drizzle-orm");
  const db = getDb();
  const zeilen = await db
    .select({ e: incomingInvoices, kategorieName: kategorien.name })
    .from(incomingInvoices)
    .leftJoin(kategorien, eq(incomingInvoices.kategorieId, kategorien.id))
    .orderBy(asc(incomingInvoices.rechnungsdatum));
  const imJahr = zeilen.filter((r) => r.e.rechnungsdatum.startsWith(jahr));
  const proMonat = new Map<string, number>();
  const proKategorie = new Map<string, number>();
  for (const r of imJahr) {
    const m = r.e.rechnungsdatum.slice(0, 7);
    proMonat.set(m, (proMonat.get(m) ?? 0) + Number(r.e.brutto));
    const kat = r.kategorieName ?? "(ohne Kategorie)";
    proKategorie.set(kat, (proKategorie.get(kat) ?? 0) + Number(r.e.brutto));
  }

  // Kategorisierte Bank-Ausgaben ohne Belegbezug (Dedup-Regel wie DATEV):
  // werden zusätzlich gezählt — genau dafür ist die Kontierung da.
  const { bankTransaktionen, kategorien: katTabelle } = await import("@db/schema");
  const { and, isNull, lt, sql } = await import("drizzle-orm");
  const bankZeilen = await db
    .select({ betrag: bankTransaktionen.betrag, datum: bankTransaktionen.datum, kategorieName: katTabelle.name })
    .from(bankTransaktionen)
    .leftJoin(katTabelle, eq(bankTransaktionen.kategorieId, katTabelle.id))
    .where(
      and(
        lt(bankTransaktionen.betrag, "0"),
        isNull(bankTransaktionen.invoiceId),
        isNull(bankTransaktionen.incomingInvoiceId),
        sql`${bankTransaktionen.kategorieId} IS NOT NULL`,
      ),
    );
  let bankAnzahl = 0;
  let bankSumme = 0;
  for (const t of bankZeilen) {
    if (!t.datum.startsWith(jahr)) continue;
    bankAnzahl++;
    const wert = Math.abs(Number(t.betrag));
    bankSumme += wert;
    const m = t.datum.slice(0, 7);
    proMonat.set(m, (proMonat.get(m) ?? 0) + wert);
    const kat = t.kategorieName ?? "(ohne Kategorie)";
    proKategorie.set(kat, (proKategorie.get(kat) ?? 0) + wert);
  }
  return c.json({
    jahr,
    gesamtBrutto: imJahr.reduce((a, r) => a + Number(r.e.brutto), 0) + bankSumme,
    anzahl: imJahr.length + bankAnzahl,
    davonBankOhneBeleg: { anzahl: bankAnzahl, brutto: bankSumme },
    proMonat: [...proMonat.entries()].map(([monat, brutto]) => ({ monat, brutto })),
    proKategorie: [...proKategorie.entries()].map(([kategorie, brutto]) => ({ kategorie, brutto })),
  });
});

app.get("/ustva", async (c) => {
  const monat = c.req.query("monat") ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(monat)) return c.json({ ok: false, fehler: "monat im Format JJJJ-MM nötig." }, 400);
  const { getDb: db2 } = await import("./queries/connection");
  const { invoices, invoiceItems, incomingInvoices } = await import("@db/schema");
  const db = db2();
  const [ausgaben, items, eingehende] = await Promise.all([
    db.select().from(invoices).where(eq(invoices.status, "finalisiert")),
    db.select().from(invoiceItems),
    db.select().from(incomingInvoices),
  ]);
  const imMonat = ausgaben.filter((r) => r.rechnungsdatum.startsWith(monat));
  const ausMap = new Map<number, { basis: number; ust: number }>();
  for (const r of imMonat) {
    const pos = items.filter((it) => it.invoiceId === r.id);
    const saetze = new Set(pos.map((it) => it.ustSatz));
    const satz = saetze.size === 1 ? [...saetze][0] : -1;
    const netto = Number(r.netto);
    const ust = Number(r.brutto) - netto;
    const e = ausMap.get(satz) ?? { basis: 0, ust: 0 };
    e.basis += netto;
    e.ust += ust;
    ausMap.set(satz, e);
  }
  const einMonat = eingehende.filter((r) => r.rechnungsdatum.startsWith(monat));
  const vorMap = new Map<number, { basis: number; ust: number }>();
  for (const r of einMonat) {
    let saetze = new Set<number>();
    try {
      const pos = JSON.parse(r.positionenJson ?? "[]") as { ustSatz: number }[];
      saetze = new Set(pos.map((p) => p.ustSatz));
    } catch { /* egal */ }
    const satz = saetze.size === 1 ? [...saetze][0] : -1;
    const e = vorMap.get(satz) ?? { basis: 0, ust: 0 };
    e.basis += Number(r.netto);
    e.ust += Number(r.ust);
    vorMap.set(satz, e);
  }
  const zuListe = (m: Map<number, { basis: number; ust: number }>) =>
    [...m.entries()].map(([satz, v]) => ({ satz, ...v })).sort((a, b) => b.basis - a.basis);
  const ustGesamt = [...ausMap.values()].reduce((a, v) => a + v.ust, 0);
  const vorGesamt = [...vorMap.values()].reduce((a, v) => a + v.ust, 0);
  return c.json({
    monat,
    ausgangsrechnungen: zuListe(ausMap),
    eingangsrechnungen: zuListe(vorMap),
    umsatzsteuer: ustGesamt,
    vorsteuer: vorGesamt,
    zahllast: ustGesamt - vorGesamt,
  });
});

// ── Mahnung löschen ─────────────────────────────────────────────────────────
app.delete("/mahnung/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { reminders } = await import("@db/schema");
  await getDb().delete(reminders).where(eq(reminders.id, id));
  await audit("mahnung_geloescht", { id });
  return c.json({ ok: true, geloescht: id });
});

// ── Aliase (Agent denkt in seinen Pfaden — beide führen zum selben Ziel) ────
function weiterleiten(c: { req: { raw: Request } }, von: string, nach: string) {
  const url = new URL(c.req.raw.url);
  // Mount-Präfix (/api/agent) gehört dem Parent — das Sub-App kennt ihn nicht;
  // ohne diesen Strip landet die Weiterleitung im Nichts (404, Bus-Verify).
  url.pathname = url.pathname.replace(/^\/api\/agent/, "").replace(von, nach);
  return app.fetch(new Request(url.toString(), c.req.raw));
}

app.post("/bankbuchungen/import", (c) => weiterleiten(c, "/bankbuchungen/import", "/bankimport"));
app.post("/eingangsrechnung", (c) => weiterleiten(c, "/eingangsrechnung", "/beleg"));
app.get("/eingangsrechnungen", (c) => weiterleiten(c, "/eingangsrechnungen", "/belege"));
app.get("/export/datev", (c) => {
  const url = new URL("http://intern/api/agent/datev-export");
  const roh = new Request(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ von: c.req.query("von") ?? "", bis: c.req.query("bis") ?? "" }),
  });
  return app.fetch(roh);
});

app.get("/bankimporte", async (c) => {
  const { bankImporte } = await import("@db/schema");
  const { desc } = await import("drizzle-orm");
  const kontoId = c.req.query("bankAccountId") ? Number(c.req.query("bankAccountId")) : null;
  const db = getDb();
  const rows = await db
    .select()
    .from(bankImporte)
    .where(kontoId ? eq(bankImporte.bankAccountId, kontoId) : undefined)
    .orderBy(desc(bankImporte.createdAt))
    .limit(50);
  return c.json({
    importe: rows.map((r) => ({
      id: r.id, bankAccountId: r.bankAccountId, dateiname: r.dateiname,
      vorlage: r.vorlage, zeilen: r.zeilen, duplikate: r.duplikate,
      summeEin: r.summeEin ? Number(r.summeEin) : null, summeAus: r.summeAus ? Number(r.summeAus) : null,
      erstelltAm: r.createdAt,
    })),
  });
});

app.delete("/bankimport/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { bankImporte, bankTransaktionen } = await import("@db/schema");
  const { and } = await import("drizzle-orm");
  const db = getDb();
  const zugeordnet = await db
    .select({ id: bankTransaktionen.id })
    .from(bankTransaktionen)
    .where(and(eq(bankTransaktionen.importId, id), eq(bankTransaktionen.status, "zugeordnet")))
    .limit(1);
  if (zugeordnet.length > 0) {
    return c.json({ ok: false, fehler: "Aus diesem Import sind bereits Zahlungen verbucht — Import bleibt (GoBD)." }, 409);
  }
  await db.delete(bankTransaktionen).where(eq(bankTransaktionen.importId, id));
  await db.delete(bankImporte).where(eq(bankImporte.id, id));
  await audit("import_geloescht", { importId: id });
  return c.json({ ok: true, geloescht: id });
});

app.post("/bankimport", async (c) => {
  const body = await bodyLesen(c);
  const bankAccountId = Number(body.bankAccountId);
  if (!bankAccountId) return c.json({ ok: false, fehler: "bankAccountId fehlt." }, 400);
  const dateiname = String(body.dateiname ?? "import");
  const db = getDb();
  const { bankAccounts } = await import("@db/schema");
  const konto = await db.query.bankAccounts.findFirst({ where: eq(bankAccounts.id, bankAccountId) });
  if (!konto) return c.json({ ok: false, fehler: "Bankkonto nicht gefunden." }, 404);

  // PDF (base64) oder CSV (Text) — beide Wege produktionserprobt
  if (body.pdfBase64) {
    const { liesSumUpKontoauszug } = await import("./lib/sumupKontoauszug");
    const { persistiereUndMatche } = await import("./bankTransaktionenRouter");
    const { zeilen, uebersprungen, uebersprungeneZeilen, meta } = await liesSumUpKontoauszug(
      new Uint8Array(Buffer.from(String(body.pdfBase64), "base64")),
    );
    const ergebnis = await persistiereUndMatche(bankAccountId, dateiname, "SumUp Kontoauszug (PDF)", zeilen, uebersprungen);
    await audit("bankimport_pdf", { bankAccountId, importiert: ergebnis.importiert, duplikate: ergebnis.duplikate });
    return c.json({ ok: true, ...ergebnis, uebersprungeneZeilen, auszugMeta: meta });
  }

  // csvBase64: Rohbytes serverseitig dekodieren (UTF-8 strikt, Fallback Windows-1252) —
  // rettet Umlaute aus Excel-/Legacy-Exporten, die als Text schon zerstört wären
  let csvText = String(body.csvText ?? "");
  if (body.csvBase64) {
    const bytes = Buffer.from(String(body.csvBase64), "base64");
    try {
      csvText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      csvText = new TextDecoder("windows-1252").decode(bytes);
    }
  }
  if (!csvText.trim()) return c.json({ ok: false, fehler: "pdfBase64, csvBase64 oder csvText nötig." }, 400);
  const { parseCsv, errate, parseZeilen, parseSumUpVollZeilen, parseSumUpBerichtZeilen, persistiereUndMatche } = await import("./bankTransaktionenRouter");
  const rows = parseCsv(csvText);
  if (rows.length === 0) return c.json({ ok: false, fehler: "Keine Datenzeilen in der CSV gefunden." }, 400);
  const { vorlage, ...mapping } = errate(Object.keys(rows[0]));
  const istVoll = mapping.betrag === "__sumup_voll__";
  const istBericht = mapping.betrag === "__sumup_bericht__";
  const { zeilen, uebersprungen } = istVoll
    ? parseSumUpVollZeilen(rows)
    : istBericht
      ? parseSumUpBerichtZeilen(rows)
      : { zeilen: parseZeilen(rows, mapping), uebersprungen: 0 };
  const ergebnis = await persistiereUndMatche(bankAccountId, dateiname, vorlage, zeilen, uebersprungen);
  await audit("bankimport_csv", { bankAccountId, vorlage, importiert: ergebnis.importiert, duplikate: ergebnis.duplikate });
  return c.json({ ok: true, vorlage, ...ergebnis });
});

// ── Mail: Lesen, Suchen, Versenden, als Beleg ───────────────────────────────
app.get("/rechnung/:id/zahlungen", async (c) => {
  const id = Number(c.req.param("id"));
  const { bankTransaktionen, bankAccounts } = await import("@db/schema");
  const { asc } = await import("drizzle-orm");
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  const rows = await db
    .select({ t: bankTransaktionen, konto: bankAccounts.bezeichnung })
    .from(bankTransaktionen)
    .leftJoin(bankAccounts, eq(bankTransaktionen.bankAccountId, bankAccounts.id))
    .where(eq(bankTransaktionen.invoiceId, id))
    .orderBy(asc(bankTransaktionen.datum));
  const summeBuchungen = rows.reduce((a, x) => a + Number(x.t.zugeordneterBetrag ?? x.t.betrag), 0);
  return c.json({
    rechnungId: id,
    nummer: r.nummer,
    brutto: Number(r.brutto),
    bezahltBetrag: Number(r.bezahltBetrag),
    bezahltAm: r.bezahltAm,
    summeZuordnungen: Math.round(summeBuchungen * 100) / 100,
    differenzManuell: Math.round((Number(r.bezahltBetrag) - summeBuchungen) * 100) / 100,
    hinweis: "differenzManuell ≠ 0 = Betrag wurde manuell (ohne Bankzuordnung) gebucht",
    zahlungen: rows.map((x) => ({
      transaktionId: x.t.id,
      datum: x.t.datum,
      betrag: Number(x.t.betrag),
      zugeordneterBetrag: x.t.zugeordneterBetrag ? Number(x.t.zugeordneterBetrag) : null,
      zugeordnetAm: x.t.zugeordnetAm,
      name: maskiereGegenstelle(karte, x.t.name),
      konto: x.konto,
      status: x.t.status,
    })),
  });
});

app.get("/mails", async (c) => {
  const { mailMails } = await import("@db/schema");
  const { and, desc, eq, gte, lte, like: driLike, or, sql } = await import("drizzle-orm");
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const q = c.req.query("q")?.trim();
  const ordner = c.req.query("ordner");
  const limit = Math.min(100, Number(c.req.query("limit") ?? 40));
  const offset = Math.max(0, Number(c.req.query("offset") ?? 0) || 0);
  const von = c.req.query("von")?.trim();
  const bis = c.req.query("bis")?.trim();
  const bedingungen = [];
  if (ordner) bedingungen.push(eq(mailMails.ordner, ordner));
  if (c.req.query("nurUngelesene") === "1" || c.req.query("nurUngelesene") === "true") {
    bedingungen.push(eq(mailMails.gelesen, false));
  }
  if (c.req.query("nurMitAnhang") === "1" || c.req.query("nurMitAnhang") === "true") {
    bedingungen.push(sql`JSON_LENGTH(${mailMails.anhaenge}) > 0`);
  }
  if (von && /^\d{4}-\d{2}-\d{2}$/.test(von)) bedingungen.push(gte(mailMails.datum, new Date(`${von}T00:00:00`)));
  if (bis && /^\d{4}-\d{2}-\d{2}$/.test(bis)) bedingungen.push(lte(mailMails.datum, new Date(`${bis}T23:59:59`)));
  if (q) {
    const muster = `%${q}%`;
    bedingungen.push(
      or(
        driLike(mailMails.betreff, muster),
        driLike(mailMails.absenderName, muster),
        driLike(mailMails.absenderAdresse, muster),
        driLike(mailMails.textPlain, muster),
      ),
    );
  }
  const rows = await getDb()
    .select()
    .from(mailMails)
    .where(bedingungen.length ? and(...bedingungen) : undefined)
    .orderBy(desc(mailMails.datum), desc(mailMails.id))
    .limit(limit)
    .offset(offset);
  return c.json({
    anzahl: rows.length,
    offset,
    mails: rows.map((m) => ({
      id: m.id, ordner: m.ordner, betreff: m.betreff,
      absender: maskiereGegenstelle(karte, m.absenderName ?? m.absenderAdresse ?? ""),
      datum: m.datum, gelesen: m.gelesen,
      anzahlAnhaenge: m.anhaenge ? (JSON.parse(m.anhaenge) as unknown[]).length : 0,
    })),
  });
});

/** Sofort-Sync (optional gezielt: {kontoId?, ordner?} im Body). Wasserzeichen-Backfill läuft dabei weiter Richtung Vergangenheit. */
app.post("/mails/sync", async (c) => {
  const { emailKonten } = await import("@db/schema");
  const { synchronisiereKonto } = await import("./imapDienst");
  let kontoFilter: number | null = null;
  let ordnerFilter: string | null = null;
  try {
    const body = await bodyLesen(c);
    kontoFilter = body.kontoId ? Number(body.kontoId) : null;
    ordnerFilter = body.ordner ? String(body.ordner) : null;
  } catch { /* leerer Body = alle Konten */ }
  const konten = await getDb().select({ id: emailKonten.id }).from(emailKonten);
  const ergebnisse = [];
  for (const k of konten) {
    if (kontoFilter && k.id !== kontoFilter) continue;
    ergebnisse.push({ kontoId: k.id, ...(await synchronisiereKonto(k.id, ordnerFilter)) });
  }
  await audit("mails_sync", { kontoFilter, ordnerFilter, ergebnisse });
  return c.json({ ok: true, konten: ergebnisse });
});

/** Mails ohne Datum: Datum aus dem IMAP-Envelope nachpflegen (Fallback: created_at). */
app.post("/mails/datum-heilen", async (c) => {
  const { heileMailDaten } = await import("./imapDienst");
  const ergebnis = await heileMailDaten();
  await audit("mails_datum_heilung", ergebnis);
  return c.json({ ok: true, ...ergebnis });
});

// ── Postfach-Ordner verwalten (Struktur aufbauen/umsortieren) ─────────────
app.post("/mail-ordner/erstellen", async (c) => {
  const body = await bodyLesen(c);
  const kontoId = Number(body.kontoId);
  const name = String(body.name ?? "").trim();
  if (!kontoId || !name) return c.json({ ok: false, fehler: "kontoId + name nötig (Unterordner mit / — z. B. INBOX/Buchhaltung)." }, 400);
  const { erstelleOrdner } = await import("./imapDienst");
  const r = await erstelleOrdner(kontoId, name);
  if (!r.ok) return c.json(r, 502);
  await audit("ordner_erstellt", { kontoId, name });
  return c.json(r);
});

app.post("/mail-ordner/umbenennen", async (c) => {
  const body = await bodyLesen(c);
  const kontoId = Number(body.kontoId);
  const alt = String(body.alt ?? "").trim();
  const neu = String(body.neu ?? "").trim();
  if (!kontoId || !alt || !neu) return c.json({ ok: false, fehler: "kontoId + alt + neu nötig." }, 400);
  const { benenneOrdnerUm } = await import("./imapDienst");
  const r = await benenneOrdnerUm(kontoId, alt, neu);
  if (!r.ok) return c.json(r, alt ? 409 : 502);
  await audit("ordner_umbenannt", { kontoId, alt, neu });
  return c.json(r);
});

app.post("/mail-ordner/loeschen", async (c) => {
  const body = await bodyLesen(c);
  const kontoId = Number(body.kontoId);
  const name = String(body.name ?? "").trim();
  if (!kontoId || !name) return c.json({ ok: false, fehler: "kontoId + name nötig. System-Ordner sind geschützt." }, 400);
  const { loescheOrdner } = await import("./imapDienst");
  const r = await loescheOrdner(kontoId, name);
  if (!r.ok) return c.json(r, 409);
  await audit("ordner_geloescht", { kontoId, name });
  return c.json(r);
});

/** Ordner-Übersicht: welche Fächer existieren (je Konto) und wie viele Mails darin liegen. */
app.get("/mail-ordner", async (c) => {
  const { mailMails } = await import("@db/schema");
  const { asc, sql } = await import("drizzle-orm");
  const rows = await getDb()
    .select({ ordner: mailMails.ordner, kontoId: mailMails.kontoId, anzahl: sql<number>`COUNT(*)` })
    .from(mailMails)
    .groupBy(mailMails.kontoId, mailMails.ordner)
    .orderBy(asc(mailMails.kontoId), asc(mailMails.ordner));
  return c.json({
    ordner: rows.map((r) => ({ kontoId: r.kontoId, ordner: r.ordner, anzahl: Number(r.anzahl) })),
    gesamt: rows.reduce((s, r) => s + Number(r.anzahl), 0),
  });
});

app.get("/mail/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { mailMails } = await import("@db/schema");
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, id) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  let anhaenge: unknown[] = [];
  try {
    anhaenge = m.anhaenge ? (JSON.parse(m.anhaenge) as unknown[]) : [];
  } catch { /* egal */ }
  const basis = {
    id: m.id, ordner: m.ordner, betreff: m.betreff,
    absender: maskiereGegenstelle(karte, m.absenderName ?? ""),
    absenderAdresse: m.absenderAdresse,
    datum: m.datum, gelesen: m.gelesen, markiert: m.markiert,
  };
  // kurz=1: ohne textHtml (Newsletter-Blobs sind 100–600 KB) — Plaintext + Metadaten reichen
  if (c.req.query("kurz") === "1" || c.req.query("kurz") === "true") {
    return c.json({
      ...basis, textPlain: m.textPlain, anhaenge,
      htmlVorhanden: Boolean(m.textHtml), htmlLaenge: m.textHtml?.length ?? 0,
    });
  }
  return c.json({ ...basis, textPlain: m.textPlain, textHtml: m.textHtml, anhaenge });
});

app.get("/mail/:id/anhang/:index", async (c) => {
  const mailId = Number(c.req.param("id"));
  const index = Number(c.req.param("index"));
  const { mailMails, postEingang } = await import("@db/schema");
  const { metaLesen } = await import("./lib/mailBeleg");
  const db = getDb();
  const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, mailId) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  const meta = metaLesen(m.anhaenge)[index] as { postEingangId?: number | null; inhalt?: string; name?: string; mime?: string } | undefined;
  if (!meta) return c.json({ ok: false, fehler: "Anhang nicht gefunden." }, 404);
  // Gesendet-Anhänge tragen ihren Inhalt direkt im Meta (kein postEingang nötig)
  if (!meta.postEingangId && meta.inhalt) {
    return c.json({ ok: true, dateiname: meta.name ?? "anhang", mime: meta.mime ?? "application/octet-stream", base64: meta.inhalt });
  }
  if (meta.postEingangId) {
    const beleg = await db.query.postEingang.findFirst({ where: eq(postEingang.id, meta.postEingangId) });
    if (beleg?.dateiInhalt) {
      return c.json({ ok: true, dateiname: beleg.originalname, mime: beleg.mime, base64: beleg.dateiInhalt });
    }
  }
  // v1.21.11 (#196): on-demand vom IMAP-Server nachladen (Bestands-Mails ohne
  // lokalen Inhalt, z. B. gesendete DOCX) — danach liegt er persistent vor
  const { ladeAnhangInhalt } = await import("./imapDienst");
  const r = await ladeAnhangInhalt(mailId, index);
  if (r) return c.json({ ok: true, ...r });
  return c.json({ ok: false, fehler: "Anhang-Inhalt ist weder lokal noch auf dem Server verfügbar." }, 404);
});

app.post("/mail/versenden", async (c) => {
  const body = await bodyLesen(c);
  const empfaenger = Array.isArray(body.empfaenger)
    ? body.empfaenger.map(String)
    : String(body.empfaenger ?? "").split(",").map((x) => x.trim());
  if (empfaenger.filter(Boolean).length === 0) return c.json({ ok: false, fehler: "empfaenger fehlt (Array oder kommagetrennt)." }, 400);
  const erlaubnis = await versandErlaubt(c, empfaenger);
  if (!erlaubnis.ok) {
    return c.json({ ok: false, fehler: "Direktversand gesperrt: weder Stufe „vollautomatik“ noch Token-Freigabeliste deckt alle Empfänger ab. Tipp: POST /mail/entwurf für den Mensch-Review-Weg." }, 403);
  }
  const betreff = String(body.betreff ?? "").trim();
  const text = String(body.text ?? "");
  if (!betreff || !text) return c.json({ ok: false, fehler: "betreff + text nötig." }, 400);
  const anhaenge = Array.isArray(body.anhaenge)
    ? (body.anhaenge as { dateiname?: unknown; base64?: unknown; mime?: unknown }[])
        .filter((a) => a?.dateiname && a?.base64)
        .map((a) => ({ dateiname: String(a.dateiname), base64: String(a.base64), mime: String(a.mime ?? "application/octet-stream") }))
    : undefined;
  const { versendeMail } = await import("./lib/mailVersand");
  const r = await versendeMail({
    kontoId: body.kontoId ? Number(body.kontoId) : undefined,
    empfaenger,
    cc: Array.isArray(body.cc) ? body.cc.map(String) : undefined,
    bcc: Array.isArray(body.bcc) ? body.bcc.map(String) : undefined,
    betreff,
    text,
    html: body.html ? String(body.html) : undefined,
    anhaenge,
    inReplyTo: body.inReplyTo ? String(body.inReplyTo) : null,
    references: body.references ? String(body.references) : null,
    mitSignatur: body.mitSignatur !== false,
  });
  await audit("mail_versendet", { empfaenger, betreff, via: erlaubnis.via, erfolg: r.ok, fehler: r.fehler });
  if (!r.ok) return c.json({ ok: false, fehler: `Versand fehlgeschlagen: ${r.fehler}` }, 502);
  return c.json({ ok: true, via: erlaubnis.via });
});

// ── Mail-Entwürfe (Agent legt vor, Mensch prüft & sendet in der UI) ────────
app.post("/mail/entwurf", async (c) => {
  const body = await bodyLesen(c);
  const empfaenger = Array.isArray(body.empfaenger)
    ? body.empfaenger.map(String).join(", ")
    : String(body.empfaenger ?? "").trim();
  const betreff = String(body.betreff ?? "").trim();
  const text = String(body.text ?? body.html ?? "");
  if (!empfaenger || !betreff || !text) return c.json({ ok: false, fehler: "empfaenger + betreff + text nötig." }, 400);
  const { mailEntwuerfe } = await import("@db/schema");
  const anhaenge = Array.isArray(body.anhaenge)
    ? (body.anhaenge as { dateiname?: unknown; base64?: unknown; mime?: unknown }[])
        .filter((a) => a?.dateiname && a?.base64)
        .map((a) => ({ dateiname: String(a.dateiname), base64: String(a.base64), mime: String(a.mime ?? "application/octet-stream") }))
    : null;
  const [{ id }] = await getDb()
    .insert(mailEntwuerfe)
    .values({
      empfaenger,
      cc: Array.isArray(body.cc) ? body.cc.map(String).join(", ") : body.cc ? String(body.cc) : null,
      bcc: Array.isArray(body.bcc) ? body.bcc.map(String).join(", ") : body.bcc ? String(body.bcc) : null,
      kontoId: body.kontoId ? Number(body.kontoId) : null,
      betreff,
      text,
      anhaenge: anhaenge ? JSON.stringify(anhaenge) : null,
      inReplyTo: body.inReplyTo ? String(body.inReplyTo) : null,
      referenzen: body.references ? String(body.references) : null,
      quelle: "agent",
    })
    .$returningId();
  await audit("mail_entwurf_angelegt", { id, empfaenger, betreff, anhaenge: anhaenge?.length ?? 0 });
  return c.json({ ok: true, id, hinweis: "Entwurf liegt im Verfassen-Tab (Entwürfe-Liste) — der Mensch prüft und sendet." });
});

app.get("/mail-entwuerfe", async (c) => {
  const { mailEntwuerfe } = await import("@db/schema");
  const { desc, eq } = await import("drizzle-orm");
  const kontoId = c.req.query("kontoId") ? Number(c.req.query("kontoId")) : null;
  const rows = await getDb()
    .select()
    .from(mailEntwuerfe)
    .where(kontoId ? eq(mailEntwuerfe.kontoId, kontoId) : undefined)
    .orderBy(desc(mailEntwuerfe.updatedAt))
    .limit(100);
  return c.json({
    anzahl: rows.length,
    entwuerfe: rows.map((e) => ({
      id: e.id, empfaenger: e.empfaenger, cc: e.cc, bcc: e.bcc, kontoId: e.kontoId,
      betreff: e.betreff, text: e.text,
      anhaenge: e.anhaenge ? (JSON.parse(e.anhaenge) as { dateiname: string }[]).map((a) => a.dateiname) : [],
      quelle: e.quelle, aktualisiert: e.updatedAt,
    })),
  });
});

/** Entwurf korrigieren (Merge — Bus #169): Felder nur ändern, nicht ersetzen-müssen. */
app.patch("/mail-entwurf/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { mailEntwuerfe } = await import("@db/schema");
  const db = getDb();
  const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, id) });
  if (!e) return c.json({ ok: false, fehler: "Entwurf nicht gefunden." }, 404);
  const patch: Record<string, unknown> = {};
  for (const feld of ["empfaenger", "cc", "bcc", "betreff", "text"] as const) {
    if (body[feld] !== undefined) patch[feld] = String(body[feld]);
  }
  if (body.kontoId !== undefined) patch.kontoId = body.kontoId ? Number(body.kontoId) : null;
  if (Array.isArray(body.anhaenge)) {
    patch.anhaenge = JSON.stringify((body.anhaenge as { dateiname?: unknown; base64?: unknown; mime?: unknown }[])
      .filter((a) => a?.dateiname && a?.base64)
      .map((a) => ({ dateiname: String(a.dateiname), base64: String(a.base64), mime: String(a.mime ?? "application/octet-stream") })));
  }
  if (Object.keys(patch).length === 0) {
    return c.json({ ok: false, fehler: "Nichts zu ändern — Felder: empfaenger, cc, bcc, betreff, text, kontoId, anhaenge." }, 400);
  }
  await db.update(mailEntwuerfe).set(patch).where(eq(mailEntwuerfe.id, id));
  await audit("mail_entwurf_korrigiert", { id, felder: Object.keys(patch) });
  return c.json({ ok: true, id, aktualisiert: Object.keys(patch) });
});

app.delete("/mail-entwurf/:id", async (c) => {
  const { mailEntwuerfe } = await import("@db/schema");
  const id = Number(c.req.param("id"));
  // v1.21.7: weiches Löschen in den Papierkorb (Retention papierkorb_tage) statt DB-Delete
  await getDb().update(mailEntwuerfe).set({ geloeschtAm: new Date() }).where(eq(mailEntwuerfe.id, id));
  await audit("mail_entwurf_verworfen", { id, modus: "papierkorb" });
  return c.json({ ok: true, verworfen: id, papierkorb: true });
});

/** Entwurf aus dem Papierkorb zurückholen (v1.21.7). */
app.post("/mail-entwurf/:id/wiederherstellen", async (c) => {
  const { mailEntwuerfe } = await import("@db/schema");
  const id = Number(c.req.param("id"));
  await getDb().update(mailEntwuerfe).set({ geloeschtAm: null }).where(eq(mailEntwuerfe.id, id));
  await audit("mail_entwurf_wiederhergestellt", { id });
  return c.json({ ok: true, id });
});

/** Entwurf direkt senden (Gate: vollautomatik ODER Token-Freigabeliste deckt alle Empfänger). */
app.post("/mail-entwurf/:id/senden", async (c) => {
  const { mailEntwuerfe } = await import("@db/schema");
  const id = Number(c.req.param("id"));
  const db = getDb();
  const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, id) });
  if (!e) return c.json({ ok: false, fehler: "Entwurf nicht gefunden." }, 404);
  const empfaenger = (e.empfaenger ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (empfaenger.length === 0) return c.json({ ok: false, fehler: "Entwurf hat keine Empfänger." }, 400);
  const erlaubnis = await versandErlaubt(c, empfaenger);
  if (!erlaubnis.ok) {
    return c.json({ ok: false, fehler: "Direktversand gesperrt (weder vollautomatik noch Freigabeliste). Der Entwurf bleibt für den Mensch-Review-Weg in der UI." }, 403);
  }
  const { versendeMail } = await import("./lib/mailVersand");
  const text = e.text ?? "";
  const r = await versendeMail({
    kontoId: e.kontoId ?? undefined,
    empfaenger,
    cc: e.cc ? e.cc.split(",").map((x) => x.trim()).filter(Boolean) : undefined,
    bcc: e.bcc ? e.bcc.split(",").map((x) => x.trim()).filter(Boolean) : undefined,
    betreff: e.betreff ?? "(kein Betreff)",
    text: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || text,
    html: text.startsWith("<") ? text : undefined,
    anhaenge: e.anhaenge ? (JSON.parse(e.anhaenge) as { dateiname: string; base64: string; mime: string }[]) : undefined,
    inReplyTo: e.inReplyTo ?? null,
    mitSignatur: true,
  });
  if (!r.ok) return c.json({ ok: false, fehler: `Versand fehlgeschlagen: ${r.fehler}` }, 502);
  await db.update(mailEntwuerfe)
    .set({ status: "gesendet", versandFehler: r.fehler ?? null, geplantesSendenAm: null })
    .where(eq(mailEntwuerfe.id, id));
  await audit("mail_entwurf_gesendet", { id, empfaenger, via: erlaubnis.via, ablageWarnung: r.fehler ?? null });
  return c.json({ ok: true, via: erlaubnis.via, gesendetAn: empfaenger, warnung: r.fehler ?? null });
});

/** Aus einer vorhandenen Mail einen Antwort-/Weiterleiten-Entwurf bauen (Anhänge optional mitnehmen). */
app.post("/mail/:id/als-entwurf", async (c) => {
  const mailId = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { mailMails } = await import("@db/schema");
  const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, mailId) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  const empfaenger = String(body.empfaenger ?? m.absenderAdresse ?? "").trim();
  if (!empfaenger) return c.json({ ok: false, fehler: "empfaenger fehlt (Original-Absender unbekannt)." }, 400);
  const betreff = String(body.betreff ?? `Re: ${m.betreff ?? ""}`).trim();
  const text = String(body.text ?? "");
  if (!text) return c.json({ ok: false, fehler: "text fehlt (Entwurfs-Inhalt)." }, 400);

  // Anhänge der Originalmail optional übernehmen (aus post_eingang)
  let anhaenge: { dateiname: string; base64: string; mime: string }[] = [];
  if (body.mitAnhaengen === true || body.mitAnhaengen === 1) {
    const { metaLesen } = await import("./lib/mailBeleg");
    const { postEingang } = await import("@db/schema");
    for (const meta of metaLesen(m.anhaenge)) {
      if (!meta.postEingangId) continue;
      const p = await getDb().query.postEingang.findFirst({ where: eq(postEingang.id, meta.postEingangId) });
      if (p?.dateiInhalt) anhaenge.push({ dateiname: p.originalname, base64: p.dateiInhalt, mime: p.mime ?? "application/octet-stream" });
    }
  }
  const { mailEntwuerfe } = await import("@db/schema");
  const [{ id }] = await getDb()
    .insert(mailEntwuerfe)
    .values({
      empfaenger,
      kontoId: m.kontoId,
      betreff,
      text,
      anhaenge: anhaenge.length ? JSON.stringify(anhaenge) : null,
      inReplyTo: m.messageId ?? null,
      quelle: "agent",
    })
    .$returningId();
  await audit("mail_als_entwurf", { mailId, entwurfId: id, anhaenge: anhaenge.length });
  return c.json({ ok: true, id, empfaenger, betreff, anhaengeUebernommen: anhaenge.length });
});

app.post("/mail/:id/als-beleg", async (c) => {
  const mailId = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const anhangIndex = body.anhangIndex !== undefined ? Number(body.anhangIndex) : undefined;
  const { alsBelegIntern } = await import("./lib/mailBeleg");
  try {
    const r = await alsBelegIntern(mailId, anhangIndex);
    await audit("mail_als_beleg", { mailId, anhangIndex, belegId: r.belegId });
    return c.json({ ok: true, ...r });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

// ── Kontakte-Kartei (Agenten-Pipeline: extrahieren → kuratieren → übernehmen)
app.get("/kontakte", async (c) => {
  const { kontakte } = await import("@db/schema");
  const { asc, like, or } = await import("drizzle-orm");
  const q = c.req.query("q")?.trim();
  const rows = await getDb()
    .select()
    .from(kontakte)
    .where(
      q
        ? or(
            like(kontakte.name, `%${q}%`),
            like(kontakte.email, `%${q}%`),
            like(kontakte.firma, `%${q}%`),
          )
        : undefined,
    )
    .orderBy(asc(kontakte.name));
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: rows.length,
    kontakte: rows.map((k) => ({
      id: k.id, typ: k.typ, kundenId: k.kundenId, lieferantId: k.lieferantId,
      name: karte.aktiv ? (k.synonym ?? maskiereGegenstelle(karte, k.name)) : k.name,
      vorname: karte.aktiv ? null : k.vorname,
      email: karte.aktiv ? null : k.email,
      telefon: karte.aktiv ? null : k.telefon,
      firma: karte.aktiv ? null : k.firma,
      strasse: karte.aktiv ? null : k.strasse,
      hausnummer: karte.aktiv ? null : k.hausnummer,
      plz: karte.aktiv ? null : k.plz,
      ort: k.ort, land: k.land,
      notiz: karte.aktiv ? null : (k.bemerkung ?? k.notiz), archiviert: k.archiviert,
      quelle: k.quelle, erstelltVon: k.erstelltVon,
    })),
  });
});

app.post("/kontakt", async (c) => {
  const body = await bodyLesen(c);
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return c.json({ ok: false, fehler: "name + gültige email nötig." }, 400);
  }
  try {
    const k = await kontaktAnlegen({
      name,
      email,
      telefon: body.telefon ? String(body.telefon) : null,
      firma: body.firma ? String(body.firma) : null,
      bemerkung: body.notiz ? String(body.notiz) : null,
      erstelltVon: "agent",
    });
    await audit("kontakt_angelegt", { id: k.id, email });
    return c.json({ ok: true, id: k.id, name, email });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

app.put("/kontakt/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const patch: KontaktEingabe = {};
  for (const feld of ["name", "email", "telefon", "firma", "notiz"] as const) {
    if (body[feld] === undefined) continue;
    if (feld === "notiz") patch.bemerkung = body[feld] === null ? null : String(body[feld]);
    else Object.assign(patch, { [feld]: body[feld] });
  }
  if (patch.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(patch.email))) {
    return c.json({ ok: false, fehler: "email ist ungültig." }, 400);
  }
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "Nichts zu ändern." }, 400);
  try {
    await kontaktAktualisieren(id, patch);
  } catch (e) {
    const fehler = e instanceof Error ? e.message : String(e);
    return c.json({ ok: false, fehler }, fehler.includes("nicht gefunden") ? 404 : 409);
  }
  await audit("kontakt_geaendert", { id, felder: Object.keys(patch) });
  return c.json({ ok: true, id });
});

app.delete("/kontakt/:id", async (c) => {
  const id = Number(c.req.param("id"));
  try {
    await kontaktAktualisieren(id, { archiviert: true });
  } catch (e) {
    const fehler = e instanceof Error ? e.message : String(e);
    return c.json({ ok: false, fehler }, fehler.includes("nicht gefunden") ? 404 : 409);
  }
  await audit("kontakt_archiviert", { id });
  return c.json({ ok: true, geloescht: id, archiviert: true, hinweis: "Stammkontakt archiviert; IDs und Belegreferenzen bleiben erhalten." });
});

/** Extraktion Vorschau: Kandidaten aus Absender-Metadaten (nichts wird geschrieben). */
app.get("/kontakte-extraktion", async (c) => {
  const kontoId = c.req.query("kontoId") ? Number(c.req.query("kontoId")) : undefined;
  const { extrahiereKandidaten } = await import("./lib/kontaktExtraktion");
  const kandidaten = await extrahiereKandidaten(kontoId);
  const { ladeSynonymKarte, maskiereGegenstelle } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: kandidaten.length,
    neu: kandidaten.filter((k) => !k.bereitsVorhanden).length,
    kandidaten: karte.aktiv
      ? kandidaten.map((k) => ({
          ...k,
          name: maskiereGegenstelle(karte, k.name),
          email: k.email.includes("@") ? `…@${k.email.split("@")[1]}` : "maskiert",
        }))
      : kandidaten,
  });
});

/** Extraktion anwenden: kuratierte Auswahl als Kontakte speichern. */
app.post("/kontakte-extraktion", async (c) => {
  const body = await bodyLesen(c);
  const kandidaten = Array.isArray(body.kandidaten) ? body.kandidaten : [];
  if (kandidaten.length === 0) {
    return c.json({ ok: false, fehler: "kandidaten fehlt: [{email, name}] — erst GET /kontakte-extraktion für die Vorschau." }, 400);
  }
  const { uebernehmeKandidaten } = await import("./lib/kontaktExtraktion");
  const ergebnis = await uebernehmeKandidaten(
    kandidaten.map((k: Record<string, unknown>) => ({ email: String(k.email), name: String(k.name) })),
  );
  await audit("kontakte_extraktion", ergebnis);
  return c.json({ ok: true, ...ergebnis });
});

// ── Anhang-Inhaltserkennung: PDF-Text / Bild-OCR (serverseitig) ────────────
app.get("/mail/:id/anhang/:index/text", async (c) => {
  const mailId = Number(c.req.param("id"));
  const index = Number(c.req.param("index"));
  const { mailMails, postEingang } = await import("@db/schema");
  const { metaLesen } = await import("./lib/mailBeleg");
  const db = getDb();
  const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, mailId) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  const meta = metaLesen(m.anhaenge)[index] as { postEingangId?: number | null; inhalt?: string; name?: string; mime?: string } | undefined;
  if (!meta) return c.json({ ok: false, fehler: "Anhang nicht gefunden." }, 404);
  let puffer: Buffer | null = null;
  let dateiname = meta.name ?? "anhang";
  let mime = meta.mime ?? "application/octet-stream";
  if (meta.postEingangId) {
    const beleg = await db.query.postEingang.findFirst({ where: eq(postEingang.id, meta.postEingangId) });
    if (!beleg?.dateiInhalt) return c.json({ ok: false, fehler: "Anhang-Datei nicht vorhanden." }, 404);
    puffer = Buffer.from(beleg.dateiInhalt, "base64");
    dateiname = beleg.originalname;
    mime = beleg.mime ?? mime;
  } else if (meta.inhalt) {
    puffer = Buffer.from(meta.inhalt, "base64");
  } else {
    return c.json({ ok: false, fehler: "Anhangtyp nur als Metadaten (kein Inhalt verfügbar)." }, 404);
  }
  const { extrahiereAnhangText } = await import("./lib/anhangText");
  const ergebnis = await extrahiereAnhangText(puffer, mime);
  if (!ergebnis.ok) return c.json({ ok: false, methode: ergebnis.methode, fehler: ergebnis.fehler }, 422);
  const text = ergebnis.text ?? "";
  return c.json({
    ok: true,
    methode: ergebnis.methode,
    dateiname,
    mime,
    text,
    // Heuristik: sehr wenig verwertbarer Text → manueller Blick nötig (schlechter Scan)
    scanHinweis: text.trim().length < 150,
  });
});

// ── Kalender (Termine für Agent + Google-ICS) ───────────────────────────────
app.get("/termine", async (c) => {
  const { termine } = await import("@db/schema");
  const { and, asc, eq, gte, lte } = await import("drizzle-orm");
  const von = c.req.query("von");
  const bis = c.req.query("bis");
  const mailId = c.req.query("mailId") ? Number(c.req.query("mailId")) : null;
  const kundenId = c.req.query("kundenId") ? Number(c.req.query("kundenId")) : null;
  const bedingungen = [];
  if (von) bedingungen.push(gte(termine.datum, von));
  if (bis) bedingungen.push(lte(termine.datum, bis));
  // mailId: Idempotenz-Anker — „gibt es zu dieser Mail schon einen Termin?"
  if (mailId) bedingungen.push(eq(termine.mailId, mailId));
  if (kundenId) bedingungen.push(eq(termine.kundenId, kundenId));
  const rows = await getDb()
    .select()
    .from(termine)
    .where(bedingungen.length ? and(...bedingungen) : undefined)
    .orderBy(asc(termine.datum), asc(termine.startZeit))
    .limit(500);
  return c.json({ anzahl: rows.length, termine: rows });
});

app.post("/termin", async (c) => {
  const body = await bodyLesen(c);
  const titel = String(body.titel ?? "").trim();
  const datum = String(body.datum ?? "");
  if (!titel) return c.json({ ok: false, fehler: "titel fehlt." }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return c.json({ ok: false, fehler: "datum im Format JJJJ-MM-TT nötig." }, 400);
  const { termine } = await import("@db/schema");
  const db = getDb();
  const zeitFeld = (v: unknown) => (v && /^\d{2}:\d{2}$/.test(String(v)) ? String(v) : null);
  const erinnereAm = body.erinnereAm && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(String(body.erinnereAm))
    ? new Date(String(body.erinnereAm).replace(" ", "T"))
    : null;
  const kundenId = body.kundenId ? Number(body.kundenId) : null;
  const serie = ["woechentlich", "14taegig", "monatlich"].includes(String(body.serie)) ? String(body.serie) : null;
  const serieId = serie ? randomBytes(8).toString("hex") : null;
  const basis = {
    startZeit: zeitFeld(body.startZeit),
    endZeit: zeitFeld(body.endZeit),
    titel,
    beschreibung: body.beschreibung ? String(body.beschreibung) : null,
    farbe: body.farbe ? String(body.farbe) : null,
    quelle: body.mailId ? "mail" : "agent",
    mailId: body.mailId ? Number(body.mailId) : null,
    kundenId,
    erinnereAm,
    serie,
    serieId,
    erstelltVon: "agent" as const,
  };
  // Serie: nächste 12 Vorkommen als eigene Termine materialisieren (einfach & robust)
  const schrittTage = serie === "woechentlich" ? 7 : serie === "14taegig" ? 14 : null;
  const daten: string[] = [datum];
  if (serie) {
    let d = new Date(`${datum}T00:00:00`);
    for (let i = 1; i < 12; i++) {
      d = new Date(d);
      if (schrittTage) d.setDate(d.getDate() + schrittTage);
      else d.setMonth(d.getMonth() + 1);
      daten.push(d.toISOString().slice(0, 10));
    }
  }
  let ersterId = 0;
  for (const d of daten) {
    const [{ id }] = await db.insert(termine).values({ ...basis, datum: d }).$returningId();
    if (!ersterId) ersterId = id;
  }
  await audit("termin_angelegt", { id: ersterId, datum, titel, serie, vorkommen: daten.length });
  return c.json({ ok: true, id: ersterId, datum, titel, ...(serie ? { serie, serieId, vorkommen: daten.length } : {}) });
});

app.put("/termin/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { termine } = await import("@db/schema");
  const db = getDb();
  const t = await db.query.termine.findFirst({ where: eq(termine.id, id) });
  if (!t) return c.json({ ok: false, fehler: "Termin nicht gefunden." }, 404);
  const patch: Record<string, unknown> = {};
  for (const feld of ["datum", "startZeit", "endZeit", "titel", "beschreibung", "farbe"] as const) {
    if (body[feld] !== undefined) patch[feld] = body[feld];
  }
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "Nichts zu ändern." }, 400);
  await db.update(termine).set(patch).where(eq(termine.id, id));
  await audit("termin_geaendert", { id, felder: Object.keys(patch) });
  return c.json({ ok: true, id });
});

app.delete("/termin/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { termine } = await import("@db/schema");
  await getDb().delete(termine).where(eq(termine.id, id));
  await audit("termin_geloescht", { id });
  return c.json({ ok: true, geloescht: id });
});

// ── Zahlungsziele & Postmanager (für den Agenten) ──────────────────────────
app.get("/zahlungsziele", async (c) => {
  const { ladeQuellEintraege } = await import("./kalenderRouter");
  const von = c.req.query("von") ?? "2000-01-01";
  const bis = c.req.query("bis") ?? "2099-12-31";
  const eintraege = await ladeQuellEintraege(von, bis);
  return c.json({
    anzahl: eintraege.length,
    ueberfaellig: eintraege.filter((e) => e.ueberfaellig).length,
    eintraege,
  });
});

app.get("/posteingang", async (c) => {
  const { postEingang, kontakte } = await import("@db/schema");
  const { desc } = await import("drizzle-orm");
  const status = c.req.query("status"); // neu / gebucht / abgelegt
  const db = getDb();
  const rows = await db
    .select({ p: postEingang, lieferantName: kontakte.name })
    .from(postEingang)
    .leftJoin(kontakte, eq(postEingang.absenderLieferantId, kontakte.lieferantId))
    .where(status ? eq(postEingang.status, status as "neu" | "gebucht" | "abgelegt") : undefined)
    .orderBy(desc(postEingang.createdAt))
    .limit(100);
  return c.json({
    anzahl: rows.length,
    eintraege: rows.map((r) => ({
      id: r.p.id,
      typ: r.p.typ,
      status: r.p.status,
      stichwort: r.p.stichwort,
      betrag: r.p.betrag ? Number(r.p.betrag) : null,
      faelligAm: r.p.faelligAm,
      wiedervorlageAm: r.p.wiedervorlageAm,
      lieferant: r.lieferantName ?? r.p.absenderFreitext,
      quelle: r.p.quelle,
      mime: r.p.mime,
      originalname: r.p.originalname,
      erstelltAm: r.p.createdAt,
    })),
  });
});

// ── DATEV-Export per API ───────────────────────────────────────────────────
app.post("/datev-export", async (c) => {
  const body = await bodyLesen(c);
  const von = String(body.von ?? "");
  const bis = String(body.bis ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(von) || !/^\d{4}-\d{2}-\d{2}$/.test(bis)) {
    return c.json({ ok: false, fehler: "von/bis im Format JJJJ-MM-TT nötig." }, 400);
  }
  const { baueDatevStapel } = await import("./exportRouter");
  const r = await baueDatevStapel(von, bis, { nurFreigegebene: body.nurFreigegebene === true || body.nurFreigegebene === 1 });
  await audit("datev_export", { von, bis, anzahl: r.anzahlBuchungen, belege: r.anzahlBelege });
  return c.json({
    ok: true,
    dateiname: r.dateiname,
    anzahlBuchungen: r.anzahlBuchungen,
    hinweise: r.hinweise,
    csvBase64: Buffer.from(r.csv, "utf8").toString("base64"),
    anzahlBelege: r.anzahlBelege,
    belegeDateiname: r.belegeDateiname ?? null,
    belegeZipBase64: r.belegeZipBase64 ?? null,
  });
});

/** Persistenter OCR-Text eines Belegs (gespeichert oder on-demand extrahiert + abgelegt). */
app.get("/beleg/:id/text", async (c) => {
  const id = Number(c.req.param("id"));
  const { incomingInvoices } = await import("@db/schema");
  const db = getDb();
  const r = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Eingangsrechnung nicht gefunden." }, 404);
  if (r.ocrText) return c.json({ ok: true, id, text: r.ocrText, quelle: "gespeichert" });
  if (!r.belegBase64 || !r.belegMime) return c.json({ ok: false, fehler: "Kein Beleg-Dateiinhalt vorhanden." }, 404);
  const { extrahiereAnhangText } = await import("./lib/anhangText");
  // v1.22.4 (#215): harte Laufzeitgrenze — defekte/riesige PDFs dürfen den
  // Request nicht endlos hängen lassen; sauberer 408 statt Client-Timeout
  const ergebnis = await Promise.race([
    extrahiereAnhangText(Buffer.from(r.belegBase64, "base64"), r.belegMime),
    new Promise<never>((_, reject) => {
      const fehler = new Error("Textextraktion dauert länger als 25 s — die PDF ist defekt oder zu groß. Bitte Datei prüfen (Seitenzahl/Scanqualität).");
      setTimeout(() => reject(fehler), 25_000);
    }),
  ]).catch((e: unknown) => ({ ok: false as const, methode: "timeout", fehler: e instanceof Error ? e.message : String(e) }));
  if (!ergebnis.ok || !ergebnis.text) {
    return c.json({ ok: false, fehler: ergebnis.fehler ?? "Kein Text lesbar.", methode: ergebnis.methode, scanHinweis: true }, ergebnis.methode === "timeout" ? 408 : 422);
  }
  await db.update(incomingInvoices).set({ ocrText: ergebnis.text.slice(0, 2_000_000) }).where(eq(incomingInvoices.id, id));
  return c.json({ ok: true, id, text: ergebnis.text, methode: ergebnis.methode, quelle: "on-demand+gespeichert", scanHinweis: ergebnis.text.trim().length < 150 });
});

/** Kundendokument an die Akte hochladen (#250): Labor/Bescheid/etc. als base64.
 *  Kategorie frei wählbar (z. B. labor, bescheid, vertrag, sonstiges). */
app.post("/kunde/:id/akte/dokument", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { kundeDokumente } = await import("@db/schema");
  const db = getDb();
  const kunde = await kundeFinden(id);
  if (!kunde) return c.json({ ok: false, fehler: "Kunde nicht gefunden." }, 404);
  const dateiname = String(body.dateiname ?? "").trim();
  const base64 = String(body.base64 ?? "").trim();
  if (!dateiname || !base64) return c.json({ ok: false, fehler: "dateiname + base64 erforderlich." }, 400);
  const mime = String(body.mime ?? "application/octet-stream").slice(0, 60);
  const kategorie = String(body.kategorie ?? "sonstiges").slice(0, 60);
  const [{ id: dokId }] = await db
    .insert(kundeDokumente)
    .values({
      customerId: id,
      dateiname: dateiname.slice(0, 255),
      base64,
      mime,
      kategorie,
      bemerkung: body.bemerkung ? String(body.bemerkung).slice(0, 2000) : null,
    })
    .$returningId();
  await audit("kunde_dokument_hochgeladen", { kundeId: id, dokumentId: dokId, dateiname, kategorie });
  return c.json({ ok: true, id: dokId, kundeId: id, kategorie });
});

/** Dokumente einer Kundenakte auflisten (#250). */
app.get("/kunde/:id/akte/dokumente", async (c) => {
  const id = Number(c.req.param("id"));
  const { kundeDokumente } = await import("@db/schema");
  const db = getDb();
  const kunde = await kundeFinden(id);
  if (!kunde) return c.json({ ok: false, fehler: "Kunde nicht gefunden." }, 404);
  const rows = await db.select().from(kundeDokumente).where(eq(kundeDokumente.customerId, id));
  return c.json({
    anzahl: rows.length,
    dokumente: rows.map((d) => ({
      id: d.id, dateiname: d.dateiname, mime: d.mime, kategorie: d.kategorie,
      bemerkung: d.bemerkung, erstelltAm: d.createdAt,
      base64: c.req.query("inhalt") === "1" ? d.base64 : undefined,
    })),
  });
});

/** Bulk-Aktion auf Belege (#217): z. B. medizinische Altbelege bereinigen.
 *  GoBD-Guard gilt pro Beleg (bezahlt/freigegeben → wird nicht gelöscht). */
app.post("/belege/bulk", async (c) => {
  const body = await bodyLesen(c);
  const aktion = String(body.aktion ?? "");
  if (aktion !== "loeschen") return c.json({ ok: false, fehler: "Nur aktion=loeschen unterstützt." }, 400);
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  if (ids.length === 0) return c.json({ ok: false, fehler: "ids (Array von Beleg-IDs) erforderlich." }, 400);
  const { incomingInvoices } = await import("@db/schema");
  const { inArray } = await import("drizzle-orm");
  const db = getDb();
  const rows = await db.select().from(incomingInvoices).where(inArray(incomingInvoices.id, ids));
  const ergebnisse: { id: number; ok: boolean; fehler?: string }[] = [];
  for (const r of rows) {
    if (r.bezahltAm) { ergebnisse.push({ id: r.id, ok: false, fehler: "bereits bezahlt — GoBD" }); continue; }
    if (r.freigabe === "freigegeben") { ergebnisse.push({ id: r.id, ok: false, fehler: "freigegeben — GoBD" }); continue; }
    await db.delete(incomingInvoices).where(eq(incomingInvoices.id, r.id));
    ergebnisse.push({ id: r.id, ok: true });
  }
  await audit("belege_bulk_geloescht", { aktion, ids, ergebnisse });
  return c.json({ ok: true, ergebnisse });
});

/** Beleg löschen — nur unbezahlte (Test-/Fehlerfassungen). GoBD: Gebuchtes bleibt. */
app.delete("/beleg/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const { incomingInvoices } = await import("@db/schema");
  const db = getDb();
  const r = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Eingangsrechnung nicht gefunden." }, 404);
  if (r.bezahltAm) return c.json({ ok: false, fehler: "Bereits bezahlt/gebucht — Löschen wäre GoBD-brüchig. Korrektur per Gegenbeleg (typ: gutschrift)." }, 409);
  await db.delete(incomingInvoices).where(eq(incomingInvoices.id, id));
  await audit("beleg_geloescht", { id, lieferant: r.lieferantName, nummer: r.nummer, brutto: r.brutto });
  return c.json({ ok: true, geloescht: id });
});

/** Postmanager-Eintrag abhaken (gebucht/abgelegt) — der fehlende Bearbeitungsweg per API. */
app.post("/posteingang/:id/status", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const status = String(body.status ?? "");
  if (!["neu", "gebucht", "abgelegt"].includes(status)) {
    return c.json({ ok: false, fehler: "status muss neu|gebucht|abgelegt sein." }, 400);
  }
  const { postEingang } = await import("@db/schema");
  const db = getDb();
  const r = await db.query.postEingang.findFirst({ where: eq(postEingang.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Eintrag nicht gefunden." }, 404);
  await db.update(postEingang).set({ status: status as "neu" | "gebucht" | "abgelegt" }).where(eq(postEingang.id, id));
  await audit("posteingang_status", { id, status });
  return c.json({ ok: true, id, status });
});

/** Entwurf finalisieren (Nummernkreis) ODER als Proforma setzen (ohne Nummer) — Bus #123. */
app.post("/rechnung/:id/finalisieren", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c).catch(() => ({} as Record<string, unknown>));
  const token = c.get("agentToken") as TokenAutonomie | undefined;
  if (await autonomie(token) !== "vollautomatik") {
    return c.json({ ok: false, fehler: "Finalisierung erfordert Vollautomatik für dieses Token oder die Instanz (Einstellungen → Agent-API)." }, 403);
  }
  try {
    if (body.typ === "proforma") {
      const { proformaSetzenIntern } = await import("./lib/proforma");
      const r = await proformaSetzenIntern(id);
      await audit("proforma_setzen", { id });
      return c.json({ ok: true, id: r.id, status: "proforma" });
    }
    const { finalisiereIntern } = await import("./lib/proforma");
    const r = await finalisiereIntern(id);
    await audit("rechnung_finalisiert", { id, nummer: r.nummer });
    return c.json({ ok: true, id: r.id, nummer: r.nummer, status: "finalisiert" });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

/** Proforma → Vorkasse setzen (abschlagBetrag = bezahlter Betrag; erst /zahlung buchen). */
app.post("/rechnung/:id/vorkasse-setzen", async (c) => {
  const id = Number(c.req.param("id"));
  try {
    const { vorkasseSetzenIntern } = await import("./lib/proforma");
    const r = await vorkasseSetzenIntern(id);
    await audit("vorkasse_setzen", { id, abschlagBetrag: r.abschlagBetrag });
    return c.json({ ok: true, ...r });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

/** Proforma → echte Rechnung (Nummernkreis + Snapshots). */
app.post("/rechnung/:id/in-rechnung-umwandeln", async (c) => {
  const id = Number(c.req.param("id"));
  const token = c.get("agentToken") as TokenAutonomie | undefined;
  if (await autonomie(token) !== "vollautomatik") {
    return c.json({ ok: false, fehler: "Umwandlung in eine Rechnung erfordert Vollautomatik für dieses Token oder die Instanz." }, 403);
  }
  try {
    const { umwandelnIntern } = await import("./lib/proforma");
    const r = await umwandelnIntern(id);
    await audit("proforma_umgewandelt", { id, nummer: r.nummer });
    return c.json({ ok: true, ...r, status: "finalisiert" });
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 409);
  }
});

/** Entwurf korrigieren: rechnungsdatum/faelligkeitsdatum (nur Entwürfe, GoBD). */
app.patch("/rechnung-entwurf/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const db = getDb();
  const r = await db.query.invoices.findFirst({ where: eq(invoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Rechnung nicht gefunden." }, 404);
  if (r.status !== "entwurf") return c.json({ ok: false, fehler: "Nur Entwürfe sind korrigierbar (GoBD)." }, 409);
  const patch: Record<string, unknown> = {};
  if (body.rechnungsdatum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.rechnungsdatum))) patch.rechnungsdatum = String(body.rechnungsdatum);
  if (body.faelligkeitsdatum && /^\d{4}-\d{2}-\d{2}$/.test(String(body.faelligkeitsdatum))) patch.faelligkeitsdatum = String(body.faelligkeitsdatum);
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "rechnungsdatum und/oder faelligkeitsdatum (JJJJ-MM-TT) angeben." }, 400);
  // #191: fachliche Validierung — Fälligkeit nie vor dem Rechnungsdatum
  const rd = (patch.rechnungsdatum as string | undefined) ?? r.rechnungsdatum;
  const fd = (patch.faelligkeitsdatum as string | undefined) ?? r.faelligkeitsdatum;
  if (fd < rd) {
    return c.json({ ok: false, fehler: `faelligkeitsdatum (${fd}) darf nicht vor rechnungsdatum (${rd}) liegen. Für „sofort zahlbar" beide Daten identisch setzen.` }, 400);
  }
  await db.update(invoices).set(patch).where(eq(invoices.id, id));
  await audit("entwurf_korrigiert", { id, ...patch });
  return c.json({ ok: true, id, rechnungsdatum: rd, faelligkeitsdatum: fd });
});

/** Beleg-Freigabe setzen (neu/geprueft/freigegeben) — audit-logged, GoBD-nachvollziehbar. */
app.post("/beleg/:id/freigabe", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const zustand = String(body.zustand ?? "");
  if (!["neu", "geprueft", "freigegeben"].includes(zustand)) {
    return c.json({ ok: false, fehler: "zustand muss neu|geprueft|freigegeben sein." }, 400);
  }
  const { incomingInvoices } = await import("@db/schema");
  const db = getDb();
  const r = await db.query.incomingInvoices.findFirst({ where: eq(incomingInvoices.id, id) });
  if (!r) return c.json({ ok: false, fehler: "Eingangsrechnung nicht gefunden." }, 404);
  await db
    .update(incomingInvoices)
    .set({
      freigabe: zustand as "neu" | "geprueft" | "freigegeben",
      freigegebenAm: zustand === "freigegeben" ? new Date() : null,
      freigegebenVon: zustand === "neu" ? null : "agent",
    })
    .where(eq(incomingInvoices.id, id));
  await audit("beleg_freigabe", { id, zustand });
  return c.json({ ok: true, id, zustand });
});

/** Klärungen lesen (offene Rückfragen der Kanzlei an Belege). */
app.get("/klaerungen", async (c) => {
  const { belegKlaerungen, incomingInvoices } = await import("@db/schema");
  const { desc, ne, eq: eqD } = await import("drizzle-orm");
  const nurAktive = c.req.query("aktiv") !== "0";
  const rows = await getDb()
    .select({ k: belegKlaerungen, lieferant: incomingInvoices.lieferantName, nummer: incomingInvoices.nummer })
    .from(belegKlaerungen)
    .leftJoin(incomingInvoices, eqD(belegKlaerungen.incomingInvoiceId, incomingInvoices.id))
    .where(nurAktive ? ne(belegKlaerungen.status, "geklaert") : undefined)
    .orderBy(desc(belegKlaerungen.updatedAt))
    .limit(200);
  return c.json({
    anzahl: rows.length,
    klaerungen: rows.map((r) => ({
      incomingInvoiceId: r.k.incomingInvoiceId,
      frage: r.k.frage,
      antwort: r.k.antwort,
      status: r.k.status,
      lieferant: r.lieferant,
      nummer: r.nummer,
    })),
  });
});

/** Monatspaket für die Kanzlei (Stapel + Beleg-ZIP + EÜR/OP-Listen-PDFs als Anhang-Satz). */
app.post("/stb-paket", async (c) => {
  const body = await bodyLesen(c);
  const von = String(body.von ?? "");
  const bis = String(body.bis ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(von) || !/^\d{4}-\d{2}-\d{2}$/.test(bis)) {
    return c.json({ ok: false, fehler: "von/bis im Format JJJJ-MM-TT nötig." }, 400);
  }
  const db = getDb();
  const stapel = await (await import("./exportRouter")).baueDatevStapel(von, bis);
  const anhaenge: { dateiname: string; base64: string; mime: string }[] = [
    { dateiname: stapel.dateiname, base64: Buffer.from(stapel.csv, "utf8").toString("base64"), mime: "text/csv" },
  ];
  if (stapel.belegeZipBase64 && stapel.belegeDateiname) {
    anhaenge.push({ dateiname: stapel.belegeDateiname, base64: stapel.belegeZipBase64, mime: "application/zip" });
  }
  const { baueBericht } = await import("./lib/berichte");
  const { renderBerichtPdf } = await import("./lib/berichtPdf");
  for (const id of ["euer", "debitoren", "kreditoren"] as const) {
    try {
      const b = await baueBericht(id, { von, bis });
      const pdf = await renderBerichtPdf(b);
      anhaenge.push({ dateiname: `${id}_${von}_${bis}.pdf`, base64: pdf.toString("base64"), mime: "application/pdf" });
    } catch { /* optional */ }
  }
  const einst = await db.query.companySettings.findFirst();
  await audit("stb_paket", { von, bis, anhaenge: anhaenge.length });
  return c.json({
    ok: true,
    anhaenge,
    kanzleiAdresse: einst?.steuerberaterEmail ?? null,
    hinweis: "Direkt weiterverwendbar als anhaenge in POST /mail/entwurf.",
  });
});

// ── Mail-Konten (Bus #95): Liste ohne Secrets, Signaturen, SMTP-Test ───────
app.get("/mail-konten", async (c) => {
  const { emailKonten } = await import("@db/schema");
  const rows = await getDb().select().from(emailKonten);
  return c.json({
    konten: rows.map((k) => ({
      id: k.id, name: k.name, benutzer: k.benutzer, host: k.host,
      smtpGesetzt: Boolean(k.smtpHost && k.smtpBenutzer),
      smtpHost: k.smtpHost ?? null, smtpPort: k.smtpPort ?? null,
      signaturGesetzt: Boolean(k.signaturNeu?.trim()),
      signaturAntwortGesetzt: Boolean(k.signaturAntwort?.trim()),
      abwesenheitAktiv: k.abwesenheitAktiv,
      letzterFehler: k.letzterFehler,
    })),
  });
});

app.get("/mail-konto/:id/signatur", async (c) => {
  const { emailKonten } = await import("@db/schema");
  const k = await getDb().query.emailKonten.findFirst({ where: eq(emailKonten.id, Number(c.req.param("id"))) });
  if (!k) return c.json({ ok: false, fehler: "Konto nicht gefunden." }, 404);
  return c.json({
    ok: true, kontoId: k.id,
    signaturNeu: k.signaturNeu ?? "", signaturAntwort: k.signaturAntwort ?? "",
    signaturAktiv: k.signaturAktiv, signaturPosition: k.signaturPosition,
  });
});

app.put("/mail-konto/:id/signatur", async (c) => {
  const body = await bodyLesen(c);
  const { emailKonten } = await import("@db/schema");
  const db = getDb();
  const k = await db.query.emailKonten.findFirst({ where: eq(emailKonten.id, Number(c.req.param("id"))) });
  if (!k) return c.json({ ok: false, fehler: "Konto nicht gefunden." }, 404);
  const patch: Record<string, unknown> = {};
  if (body.signaturNeu !== undefined) patch.signaturNeu = String(body.signaturNeu);
  if (body.signaturAntwort !== undefined) patch.signaturAntwort = String(body.signaturAntwort);
  // v1.22.0: Toggle + Platzierung (an/aus, unten/über Zitat)
  if (body.signaturAktiv !== undefined) patch.signaturAktiv = body.signaturAktiv === true || body.signaturAktiv === 1 || body.signaturAktiv === "true";
  if (body.signaturPosition !== undefined) {
    if (!["unten", "oben"].includes(String(body.signaturPosition))) {
      return c.json({ ok: false, fehler: "signaturPosition muss 'unten' oder 'oben' sein." }, 400);
    }
    patch.signaturPosition = String(body.signaturPosition);
  }
  if (Object.keys(patch).length === 0) return c.json({ ok: false, fehler: "signaturNeu/signaturAntwort/signaturAktiv/signaturPosition angeben." }, 400);
  await db.update(emailKonten).set(patch).where(eq(emailKonten.id, k.id));
  await audit("mail_konto_signatur", { kontoId: k.id, felder: Object.keys(patch) });
  return c.json({ ok: true, kontoId: k.id });
});

/** SMTP-Verbindungstest (nodemailer verify) — macht fehlende/falsche Zugangsdaten sofort sichtbar. */
app.post("/mail-konto/:id/smtp-test", async (c) => {
  const { ladeSmtpKonto } = await import("./lib/smtp");
  const id = Number(c.req.param("id"));
  try {
    const { transporter, kontoName } = await ladeSmtpKonto(id);
    await transporter.verify();
    await audit("smtp_test", { kontoId: id, ok: true });
    return c.json({ ok: true, konto: kontoName });
  } catch (e) {
    const fehler = e instanceof Error ? e.message.slice(0, 300) : String(e);
    await audit("smtp_test", { kontoId: id, ok: false, fehler });
    return c.json({ ok: false, fehler }, 502);
  }
});

// ── Unternehmens-Stammdaten (Bus #85): lesen + mergen, schreib-auditiert ────
const UNTERNEHMEN_FELDER = [
  "name", "strasse", "plz", "ort", "land", "email", "telefon", "webseite",
  "ustIdNr", "steuernummer", "handelsregister",
  "eori", "betriebsnummer", "bgMitgliedsnummer", "ihk", "glaeubigerId",
] as const;

app.get("/unternehmen", async (c) => {
  const s = await getDb().query.companySettings.findFirst({ where: eq(companySettings.id, 1) });
  if (!s) return c.json({ ok: false, fehler: "Stammdaten nicht gefunden." }, 404);
  const daten: Record<string, unknown> = {};
  for (const f of UNTERNEHMEN_FELDER) daten[f] = (s as Record<string, unknown>)[f] ?? null;
  return c.json(daten);
});

app.post("/unternehmen", async (c) => {
  const body = await bodyLesen(c);
  const patch: Record<string, unknown> = {};
  for (const f of UNTERNEHMEN_FELDER) {
    if (body[f] !== undefined) {
      const v = String(body[f]).trim();
      patch[f] = v === "" ? null : v.slice(0, 255);
    }
  }
  if (Object.keys(patch).length === 0) {
    return c.json({ ok: false, fehler: `Keine Felder zum Aktualisieren. Erlaubt: ${UNTERNEHMEN_FELDER.join(", ")}` }, 400);
  }
  const db = getDb();
  await db
    .insert(companySettings)
    .values({ id: 1, ...patch } as never)
    .onDuplicateKeyUpdate({ set: { id: 1, ...patch } as never });
  await audit("unternehmen_aktualisiert", { felder: Object.keys(patch), werte: patch });
  return c.json({ ok: true, aktualisiert: Object.keys(patch) });
});

// ── Berichte (Berichtszentrale; Kundennamen pseudonymisiert) ───────────────
app.get("/berichte/katalog", async (c) => {
  const { BERICHT_KATALOG } = await import("./lib/berichte");
  return c.json({ berichte: BERICHT_KATALOG });
});

app.get("/berichte/:id", async (c) => {
  const id = c.req.param("id");
  const heuteS = heute();
  const von = c.req.query("von") ?? `${heuteS.slice(0, 4)}-01-01`;
  const bis = c.req.query("bis") ?? heuteS;
  const kontoId = c.req.query("kontoId") ? Number(c.req.query("kontoId")) : undefined;
  const satz = c.req.query("satz") ? Number(c.req.query("satz")) : undefined;
  const format = c.req.query("format") ?? "json"; // json | csv | pdf
  const { baueBericht } = await import("./lib/berichte");
  try {
    const bericht = await baueBericht(id, { von, bis, kontoId, satz });
    // DSGVO: Kundennamen in Berichten pseudonymisieren (gilt für alle Ausgabeformate)
    const { ladeSynonymKarte, agentName } = await import("./lib/pseudonym");
    const karte = await ladeSynonymKarte(c.get("agentToken"));
    if (karte.aktiv && ["debitoren", "zahlungsverhalten", "umsatz-kunden", "zm"].includes(id)) {
      const kunden = await listeKunden(undefined, true);
      bericht.zeilen = bericht.zeilen.map((z) => ({
        ...z,
        zellen: z.zellen.map((v) => {
          if (typeof v !== "string") return v;
          const k = kunden.find((x) => x.name === v);
          return k ? agentName(karte, k.id, k.name) : v;
        }),
      }));
    }

    if (format === "csv") {
      const esc = (v: string | number | null) => `"${(v === null || v === undefined ? "" : String(v)).replaceAll('"', '""')}"`;
      const dez = (v: unknown, rechts?: boolean) =>
        typeof v === "number" && rechts ? String(v).replace(".", ",") : v;
      const zeilen = [
        bericht.spalten.map((s) => esc(s.titel)).join(";"),
        ...bericht.zeilen.map((z) => z.zellen.map((v, i) => esc(dez(v, bericht.spalten[i]?.rechts) as string | number | null)).join(";")),
        ...(bericht.summenZeile ? [bericht.summenZeile.map((v, i) => esc(dez(v, bericht.spalten[i]?.rechts) as string | number | null)).join(";")] : []),
      ];
      const csv = "﻿" + zeilen.join("\r\n");
      return c.json({
        ok: true,
        dateiname: `${bericht.id}_${bericht.zeitraum.von}_${bericht.zeitraum.bis}.csv`,
        base64: Buffer.from(csv, "utf8").toString("base64"),
        mime: "text/csv",
      });
    }

    if (format === "pdf") {
      const { renderBerichtPdf } = await import("./lib/berichtPdf");
      const pdf = await renderBerichtPdf(bericht);
      return c.json({
        ok: true,
        dateiname: `${bericht.id}_${bericht.zeitraum.von}_${bericht.zeitraum.bis}.pdf`,
        base64: pdf.toString("base64"),
        mime: "application/pdf",
      });
    }

    return c.json(bericht);
  } catch (e) {
    return c.json({ ok: false, fehler: e instanceof Error ? e.message : String(e) }, 400);
  }
});

// ── v1.17.0: Beleg-Extraktion, Mail-Status, Audit, Webhooks, Briefing ──────

/** OCR + strukturierte Extraktion aus einer Datei (Beleg-Vorentwurf). */
app.post("/beleg/extrahieren", async (c) => {
  const body = await bodyLesen(c);
  const base64 = String(body.base64 ?? "");
  const mime = String(body.mime ?? "application/pdf");
  if (!base64) return c.json({ ok: false, fehler: "base64 fehlt." }, 400);
  try {
    const { extrahiereAnhangText } = await import("./lib/anhangText");
    const { extrahiereBelegFelder } = await import("./lib/belegExtraktion");
    const text = await extrahiereAnhangText(Buffer.from(base64, "base64"), mime);
    if (!text.ok || !text.text) {
      return c.json({ ok: false, fehler: text.fehler ?? "Kein Text lesbar.", methode: text.methode, scanHinweis: true }, 422);
    }
    const felder = extrahiereBelegFelder(text.text);
    return c.json({
      ok: true,
      methode: text.methode,
      felder,
      textVorschau: text.text.slice(0, 500),
      scanHinweis: text.text.trim().length < 150,
    });
  } catch (e) {
    // Nie 500: bei jedem Fehler sauber 422 mit Diagnose (z. B. defekte Datei, fehlende OCR-Tools)
    return c.json({
      ok: false,
      fehler: `Extraktion fehlgeschlagen: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`,
      scanHinweis: true,
    }, 422);
  }
});

/** Mail-Status: gelesen/ungelesen (lokal; IMAP-Flag wird beim nächsten Sync nicht überschrieben). */
app.post("/mail/:id/gelesen", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const status = body.status === true || body.status === 1 || body.status === "1" || body.status === "true";
  const { mailMails } = await import("@db/schema");
  await getDb().update(mailMails).set({ gelesen: status }).where(eq(mailMails.id, id));
  await audit("mail_gelesen", { id, status });
  return c.json({ ok: true, id, gelesen: status });
});

/** Mail-Markierung (Brain-Flag, z. B. Follow-up). */
app.post("/mail/:id/markierung", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const status = body.status === true || body.status === 1 || body.status === "1" || body.status === "true";
  const { mailMails } = await import("@db/schema");
  await getDb().update(mailMails).set({ markiert: status }).where(eq(mailMails.id, id));
  await audit("mail_markierung", { id, status });
  return c.json({ ok: true, id, markiert: status });
});

/** Mail löschen — v1.21.7: WEICH in den Papierkorb (Retention papierkorb_tage, Default 14 Tage).
 *  Endgültiges Löschen (IMAP + lokal) nur noch über /mail/:id/endgueltig-loeschen. */
app.post("/mail/:id/loeschen", async (c) => {
  const id = Number(c.req.param("id"));
  const { mailMails } = await import("@db/schema");
  await getDb().update(mailMails).set({ geloeschtAm: new Date() }).where(eq(mailMails.id, id));
  await audit("mail_geloescht", { id, modus: "papierkorb" });
  return c.json({ ok: true, papierkorb: true });
});

/** Mail ENDGÜLTIG löschen (IMAP + lokal) — bisheriges Verhalten via Notfall-Pfad. */
app.post("/mail/:id/endgueltig-loeschen", async (c) => {
  const id = Number(c.req.param("id"));
  const { loescheMailNotfall } = await import("./imapDienst");
  const r = await loescheMailNotfall(id);
  if (!r.ok) return c.json({ ok: false, fehler: r.fehler }, 502);
  await audit("mail_endgueltig_geloescht", { id, modus: r.modus });
  return c.json({ ok: true, modus: r.modus });
});

/** Mail aus dem Papierkorb zurückholen (v1.21.7). */
app.post("/mail/:id/wiederherstellen", async (c) => {
  const id = Number(c.req.param("id"));
  const { mailMails } = await import("@db/schema");
  await getDb().update(mailMails).set({ geloeschtAm: null }).where(eq(mailMails.id, id));
  await audit("mail_wiederhergestellt", { id });
  return c.json({ ok: true, id });
});

/** Mail in anderen IMAP-Ordner verschieben (Server-Move + lokale Aktualisierung). */
app.post("/mail/:id/verschieben", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const ziel = String(body.ordner ?? "").trim();
  if (!ziel) return c.json({ ok: false, fehler: "ordner (Ziel) fehlt." }, 400);
  const { mailMails } = await import("@db/schema");
  const db = getDb();
  const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, id) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  const { verschiebeMail } = await import("./imapDienst");
  const r = await verschiebeMail(m.kontoId, m.ordner, m.uid, ziel);
  if (!r.ok) return c.json({ ok: false, fehler: r.fehler }, 502);
  // v1.21.11 (#197): lokale UID-Kollision im Zielordner heilen statt HTTP 500
  const { verschiebeMailLokal } = await import("./lib/mailVerschieben");
  const lokal = await verschiebeMailLokal(m, ziel);
  if (!lokal.ok) return c.json({ ok: false, fehler: lokal.fehler }, 409);
  await audit("mail_verschoben", { id, von: m.ordner, nach: ziel, zusammengefuehrt: lokal.zusammengefuehrt ?? false });
  return c.json({ ok: true, id, ordner: ziel, zusammengefuehrt: lokal.zusammengefuehrt ?? false });
});

/** Versand-Log: was ging (automatisch) raus — mail_log der letzten 200 Sendungen. */
app.get("/versand-log", async (c) => {
  const { mailLog } = await import("@db/schema");
  const rows = await getDb().select().from(mailLog).orderBy(desc(mailLog.gesendetAm)).limit(200);
  const { ladeSynonymKarte, maskiereLogText } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: rows.length,
    sendungen: rows.map((r) => ({
      id: r.id, belegArt: r.belegArt, belegId: r.belegId,
      empfaenger: maskiereLogText(karte, r.empfaenger ?? ""),
      betreff: maskiereLogText(karte, r.betreff ?? ""),
      erfolg: r.erfolg, fehler: maskiereLogText(karte, r.fehler ?? ""), gesendetAm: r.gesendetAm,
    })),
  });
});

/** Audit-Log lesen: jede Agent-Aktion (Zeit, Aktion, Details). GoBD-Transparenz. */
app.get("/audit-log", async (c) => {
  const { and, gte, lte, like } = await import("drizzle-orm");
  const bedingungen = [];
  const von = c.req.query("von");
  const bis = c.req.query("bis");
  const aktion = c.req.query("aktion");
  if (von && /^\d{4}-\d{2}-\d{2}$/.test(von)) bedingungen.push(gte(agentLog.createdAt, new Date(`${von}T00:00:00`)));
  if (bis && /^\d{4}-\d{2}-\d{2}$/.test(bis)) bedingungen.push(lte(agentLog.createdAt, new Date(`${bis}T23:59:59`)));
  if (aktion) bedingungen.push(like(agentLog.aktion, `%${aktion}%`));
  const rows = await getDb()
    .select()
    .from(agentLog)
    .where(bedingungen.length ? and(...bedingungen) : undefined)
    .orderBy(desc(agentLog.id))
    .limit(Math.min(500, Number(c.req.query("limit") ?? 200)));
  const { ladeSynonymKarte, maskiereLogText } = await import("./lib/pseudonym");
  const karte = await ladeSynonymKarte(c.get("agentToken"));
  return c.json({
    anzahl: rows.length,
    eintraege: rows.map((r) => ({ id: r.id, aktion: r.aktion, details: maskiereLogText(karte, r.details ?? ""), zeit: r.createdAt })),
  });
});

// ── Webhooks (Echtzeit statt Polling) ───────────────────────────────────────
app.get("/webhooks", async (c) => {
  const { webhooks } = await import("@db/schema");
  const rows = await getDb().select().from(webhooks);
  return c.json({ anzahl: rows.length, webhooks: rows });
});

app.post("/webhooks", async (c) => {
  const body = await bodyLesen(c);
  const ereignis = String(body.ereignis ?? "");
  const url = String(body.url ?? "").trim();
  if (!["mail.neu", "bankbuchung.neu"].includes(ereignis)) {
    return c.json({ ok: false, fehler: "ereignis muss mail.neu oder bankbuchung.neu sein." }, 400);
  }
  if (!/^https?:\/\//.test(url)) return c.json({ ok: false, fehler: "url muss mit http(s):// beginnen." }, 400);
  const { webhooks } = await import("@db/schema");
  const [{ id }] = await getDb().insert(webhooks).values({ ereignis, url }).$returningId();
  await audit("webhook_registriert", { id, ereignis, url });
  return c.json({ ok: true, id });
});

app.delete("/webhooks/:id", async (c) => {
  const { webhooks } = await import("@db/schema");
  const id = Number(c.req.param("id"));
  await getDb().delete(webhooks).where(eq(webhooks.id, id));
  await audit("webhook_geloescht", { id });
  return c.json({ ok: true, geloescht: id });
});

/** Morgen-Briefing in einem Call: Fristen, neue Mails, offene Bankbuchungen, Aufgaben. */
app.get("/uebersicht/heute", async (c) => {
  const db = getDb();
  const heuteS = heute();
  const { ladeQuellEintraege } = await import("./kalenderRouter");
  const quellen = await ladeQuellEintraege("2000-01-01", heuteS);
  const { mailMails, termine } = await import("@db/schema");
  const { and, eq: eqD, gte, sql } = await import("drizzle-orm");
  const [neueMails] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(mailMails)
    .where(gte(mailMails.createdAt, new Date(Date.now() - 24 * 3600 * 1000)));
  const [ungelesen] = await db.select({ n: sql<number>`COUNT(*)` }).from(mailMails).where(eqD(mailMails.gelesen, false));
  const { bankTransaktionen } = await import("@db/schema");
  const [offenBank] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(bankTransaktionen)
    .where(and(eqD(bankTransaktionen.status, "offen"), sql`${bankTransaktionen.invoiceId} IS NULL`, sql`${bankTransaktionen.incomingInvoiceId} IS NULL`));
  const termineHeute = await db.select().from(termine).where(eqD(termine.datum, heuteS));
  const aufgabenOffen = await db.select().from(agentAufgaben).where(eqD(agentAufgaben.erledigt, false));
  return c.json({
    datum: heuteS,
    ueberfaelligeZiele: quellen.filter((q) => q.ueberfaellig),
    termineHeute: termineHeute.map((t) => ({ id: t.id, titel: t.titel, startZeit: t.startZeit })),
    mailsNeu24h: Number(neueMails?.n ?? 0),
    mailsUngelesen: Number(ungelesen?.n ?? 0),
    bankOffenOhneZuordnung: Number(offenBank?.n ?? 0),
    aufgabenOffen: aufgabenOffen.map((a) => ({
      id: a.id, text: a.text, prioritaet: a.prioritaet, faelligAm: a.faelligAm,
    })),
  });
});

/** Direkt aus einer Mail einen Kalender-Termin anlegen (Workflow-Zucker für /termin). */
app.post("/mail/:id/als-termin", async (c) => {
  const mailId = Number(c.req.param("id"));
  const body = await bodyLesen(c);
  const { mailMails, termine } = await import("@db/schema");
  const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, mailId) });
  if (!m) return c.json({ ok: false, fehler: "Mail nicht gefunden." }, 404);
  const datum = String(body.datum ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return c.json({ ok: false, fehler: "datum im Format JJJJ-MM-TT nötig (aus dem Mail-Text erkannt)." }, 400);
  const titel = String(body.titel ?? m.betreff ?? "Termin aus Mail").trim();
  // Idempotenz: derselbe Mail-Termin nicht doppelt
  const vorhanden = await getDb().query.termine.findFirst({ where: eq(termine.mailId, mailId) });
  if (vorhanden) return c.json({ ok: true, id: vorhanden.id, hinweis: "Zu dieser Mail existiert bereits ein Termin.", bereitsVorhanden: true });
  const zeitFeld = (v: unknown) => (v && /^\d{2}:\d{2}$/.test(String(v)) ? String(v) : null);
  const [{ id }] = await getDb()
    .insert(termine)
    .values({
      datum,
      startZeit: zeitFeld(body.startZeit),
      endZeit: zeitFeld(body.endZeit),
      titel,
      beschreibung: body.beschreibung ? String(body.beschreibung) : `Aus Mail #${mailId}: ${m.betreff ?? ""}`,
      quelle: "mail",
      mailId,
      erstelltVon: "agent",
    })
    .$returningId();
  await audit("mail_als_termin", { mailId, terminId: id, datum });
  return c.json({ ok: true, id, datum, titel });
});

// #248.3: DB-Fehlertexte für Agenten lesbar machen (statt generischem 500).
// Passwörter/Credentials werden NICHT durchgereicht.
app.onError((err, c) => {
  const msg = err instanceof Error ? err.message : String(err);
  const istDataTooLong = /data too long|too large|packet/i.test(msg);
  console.error(`[agent] Fehler: ${msg.slice(0, 300)}`);
  return c.json({
    ok: false,
    fehler: istDataTooLong
      ? `Datenbank-Limit überschritten (Anhang zu groß): ${msg.slice(0, 300)}`
      : `Interner Fehler: ${msg.slice(0, 300)}`,
  }, istDataTooLong ? 413 : 500);
});

export default app;
