// ── Sende-Queue für Entwürfe (v1.20): Undo-Send-Verzögerung + Senden-Später ─
// Ein Pfad für beides: geplantesSendenAm = jetzt+X s (Undo) oder Wunschzeitpunkt
// (Später senden). Ein 15s-Job holt fällige Ausgang-Zeilen ab und versendet.
import { eq, and, lte } from "drizzle-orm";
import { getDb } from "../queries/connection";
import { mailEntwuerfe } from "@db/schema";
import { htmlZuLesetext } from "./uebersetzen";

/** Entwurf versenden (geteilt von API + Queue). Erfolg → Zeile weg, Fehler → versandFehler + Retry-Backoff. */
export async function sendeEntwurf(id: number): Promise<{ ok: boolean; fehler?: string }> {
  const db = getDb();
  const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, id) });
  if (!e) return { ok: false, fehler: "Entwurf nicht gefunden." };
  const empfaenger = (e.empfaenger ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (empfaenger.length === 0) {
    await db.update(mailEntwuerfe).set({ versandFehler: "Kein Empfänger angegeben." }).where(eq(mailEntwuerfe.id, id));
    return { ok: false, fehler: "Kein Empfänger angegeben." };
  }
  try {
    const { versendeMail } = await import("./mailVersand");
    const text = e.text ?? "";
    // Signatur-Regel (#174): UI-Entwürfe (quelle=mensch) haben die Signatur seit 1.21.3 sichtbar
    // im Editor — der Server hängt bei ihnen NIE nach (manuell entfernt = gewollt).
    // Agent-Entwürfe (quelle=agent) bekommen sie angehängt, wenn sie im Text fehlt.
    let mitSignatur = false;
    if (e.quelle === "agent") {
      const settings = await db.query.companySettings.findFirst();
      const { emailKonten } = await import("@db/schema");
      const konto = e.kontoId ? await db.query.emailKonten.findFirst({ where: eq(emailKonten.id, e.kontoId) }) : null;
      const sigQuelle = ((e.inReplyTo ? konto?.signaturAntwort : konto?.signaturNeu) ?? "").trim() || (settings?.signatur ?? "").trim();
      if (sigQuelle && !text.includes('data-signatur="1"') && !text.includes(sigQuelle) && !text.includes(sigQuelle.replace(/\n/g, "<br>"))) mitSignatur = true;
    }
    const r = await versendeMail({
      kontoId: e.kontoId ?? undefined,
      empfaenger,
      cc: e.cc ? e.cc.split(",").map((x) => x.trim()).filter(Boolean) : undefined,
      bcc: e.bcc ? e.bcc.split(",").map((x) => x.trim()).filter(Boolean) : undefined,
      betreff: e.betreff ?? "(kein Betreff)",
      text: (() => {
        // v1.22.3 (Lea): Plain-Text-Alternative mit Absatzstruktur statt Alles-in-einer-Zeile.
        // HTML-Entwürfe bekommen den strukturierten Lesetext (Absätze bleiben erhalten).
        if (text.trimStart().startsWith("<")) return htmlZuLesetext(text);
        return text.replace(/\s+/g, " ").trim() || text;
      })(),
      html: text.startsWith("<") ? text : undefined,
      anhaenge: e.anhaenge ? (JSON.parse(e.anhaenge) as { dateiname: string; base64: string; mime: string }[]) : undefined,
      inReplyTo: e.inReplyTo ?? null,
      mitSignatur,
    });
    if (!r.ok) {
      await fehlerMitBackoff(id, r.fehler ?? "Unbekannter Fehler");
      return { ok: false, fehler: r.fehler };
    }
    // v1.21.7: NIE mehr hart löschen — der Entwurf bleibt als status=gesendet
    // mit komplettem Inhalt + Anhängen als Versand-Beleg erhalten. Fängt auch den
    // Fall ab, dass die IMAP-Gesendet-Ablage scheitert: die Mail bleibt lokal
    // sichtbar (Sidebar „Gesendet"), statt nur noch beim Empfänger zu existieren.
    await db
      .update(mailEntwuerfe)
      .set({ status: "gesendet", versandFehler: r.fehler ?? null, geplantesSendenAm: null })
      .where(eq(mailEntwuerfe.id, id));
    return { ok: true };
  } catch (err) {
    // Exceptions (z. B. fehlende SMTP-Zugangsdaten, Netz down) dürfen nie versanden —
    // sie gehören als versandFehler in den Ausgang (#96).
    const fehler = err instanceof Error ? err.message.slice(0, 400) : String(err);
    await fehlerMitBackoff(id, fehler);
    return { ok: false, fehler };
  }
}

/** Fehler speichern + Retry-Termin setzen (max 3 Versuche, dann liegt es beim Menschen). */
async function fehlerMitBackoff(id: number, fehler: string): Promise<void> {
  const db = getDb();
  const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, id) });
  const versuche = (e?.versandVersuche ?? 0) + 1;
  await db
    .update(mailEntwuerfe)
    .set({
      versandFehler: fehler,
      versandVersuche: versuche,
      // nächster Auto-Versuch in 15 min — nur, wenn das Maximum nicht erreicht ist
      geplantesSendenAm: versuche < 3 ? new Date(Date.now() + 15 * 60_000) : null,
    })
    .where(eq(mailEntwuerfe.id, id));
}

/** 15s-Job: fällige Ausgang-Einträge (geplantesSendenAm <= jetzt) versenden. */
export function starteEntwurfQueue(): void {
  setInterval(async () => {
    try {
      const db = getDb();
      const faellig = await db
        .select({ id: mailEntwuerfe.id })
        .from(mailEntwuerfe)
        .where(and(eq(mailEntwuerfe.status, "ausgang"), lte(mailEntwuerfe.geplantesSendenAm, new Date())))
        .limit(10);
      for (const e of faellig) {
        const r = await sendeEntwurf(e.id);
        if (!r.ok) console.error(`[queue] Entwurf #${e.id}: ${r.fehler}`);
      }
    } catch (e) {
      console.error("[queue] Takt-Fehler:", e instanceof Error ? e.message : e);
    }
  }, 15_000);
}
