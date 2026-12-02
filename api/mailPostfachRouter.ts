// ── Mail-Postfach: Ordner, Liste, Detail, Anhang, Sync ─────────────────────
// Liest aus mail_mails (DB, schnell + durchsuchbar). Anhaenge liegen (wenn
// PDF/JPG/PNG) im Post Manager; darauf verweist die Meta.
import { z } from "zod";
import { authedQuery, createRouter } from "./middleware";
import { getDb } from "./queries/connection";
import { mailMails, emailKonten, postEingang } from "@db/schema";
import { and, asc, desc, eq, isNull, like, or, sql } from "drizzle-orm";

/** Sichtbare Konto-IDs des Benutzers (users.mailKontoIds JSON; null = alle). */
async function sichtbareKontoIds(user: { id?: number } | undefined): Promise<number[] | null> {
  if (!user?.id) return null; // aeltere Sessions/Kontexte: alles sichtbar
  const { users } = await import("@db/schema");
  const u = await getDb().query.users.findFirst({ where: eq(users.id, user.id) });
  if (!u?.mailKontoIds) return null; // alle sichtbar
  try {
    return JSON.parse(u.mailKontoIds) as number[];
  } catch {
    return null;
  }
}

/** Wirft FORBIDDEN wenn das Konto fuer den Benutzer nicht sichtbar ist. */
async function pruefeSichtbarkeit(user: { id?: number } | undefined, kontoId: number): Promise<void> {
  const ids = await sichtbareKontoIds(user);
  if (ids && !ids.includes(kontoId)) {
    throw new Error("Dieses Postfach ist für deinen Benutzer nicht freigegeben.");
  }
}

function metaLesen(anhaenge: string | null): { name: string; mime: string; groesse: number; postEingangId: number | null }[] {
  if (!anhaenge) return [];
  try {
    return JSON.parse(anhaenge) as { name: string; mime: string; groesse: number; postEingangId: number | null }[];
  } catch {
    return [];
  }
}

export const mailPostfachRouter = createRouter({
  /** Konten + Ordner + Zaehler (ungelesen je Ordner). */
  postfaecher: authedQuery.query(async ({ ctx }) => {
    const db = getDb();
    const sichtbar = await sichtbareKontoIds(ctx.user);
    let konten = await db.select().from(emailKonten).orderBy(asc(emailKonten.name));
    if (sichtbar) konten = konten.filter((k) => sichtbar.includes(k.id));
    const aus = [];
    for (const k of konten) {
      const ordner = await db
        .select({
          ordner: mailMails.ordner,
          anzahl: sql<string>`COUNT(*)`,
          ungelesen: sql<string>`SUM(CASE WHEN ${mailMails.gelesen} = 0 THEN 1 ELSE 0 END)`,
        })
        .from(mailMails)
        .where(and(eq(mailMails.kontoId, k.id), isNull(mailMails.geloeschtAm)))
        .groupBy(mailMails.ordner);
      // Entdeckte Fächer (ordnerListe) mit einblenden — auch ohne Mails darin
      const stats = new Map(ordner.map((o) => [o.ordner, { anzahl: Number(o.anzahl), ungelesen: Number(o.ungelesen) }]));
      let entdeckt: string[] = [];
      try {
        entdeckt = k.ordnerListe ? (JSON.parse(k.ordnerListe) as string[]) : [];
      } catch { /* keine Liste */ }
      const ordnerNamen = [...new Set([...entdeckt, ...stats.keys()])];
      aus.push({
        id: k.id,
        name: k.name,
        benutzer: k.benutzer,
        aktiv: k.aktiv,
        letzterAbruf: k.letzterAbruf,
        letzterFehler: k.letzterFehler,
        signaturNeu: k.signaturNeu ?? null,
        signaturAntwort: k.signaturAntwort ?? null,
        signaturAktiv: k.signaturAktiv,
        signaturPosition: k.signaturPosition,
        ordner: ordnerNamen.map((name) => ({
          name,
          anzahl: stats.get(name)?.anzahl ?? 0,
          ungelesen: stats.get(name)?.ungelesen ?? 0,
        })),
      });
    }
    return aus;
  }),

  /** Mail-Liste mit Suche/Filtern. */
  liste: authedQuery
    .input(
      z.object({
        kontoId: z.number().optional(),
        ordner: z.string().optional(),
        q: z.string().optional(),
        nurUngelesene: z.boolean().optional(),
        richtung: z.enum(["alle", "empfangen", "gesendet", "markiert"]).optional(),
        filter: z.enum(["alle", "ungelesen", "gelesen", "markiert", "gesendet", "empfangen"]).optional(),
        sortBy: z.enum(["datum", "absender", "groesse"]).optional(),
        sortDir: z.enum(["asc", "desc"]).optional(),
        von: z.string().optional(),
        bis: z.string().optional(),
        seite: z.number().int().min(1).default(1),
      }),
    )
    .query(async ({ input, ctx }) => {
      const db = getDb();
      if (input.kontoId) await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const sichtbar = await sichtbareKontoIds(ctx.user);
      const bedingungen = [];
      let relevanz: ReturnType<typeof sql> | null = null;
      // v1.21.7: Papierkorb-Einträge tauchen in der normalen Liste nie auf
      bedingungen.push(isNull(mailMails.geloeschtAm));
      if (input.kontoId) bedingungen.push(eq(mailMails.kontoId, input.kontoId));
      else if (sichtbar) bedingungen.push(sql`${mailMails.kontoId} IN (${sql.join(sichtbar.map((i) => sql`${i}`), sql`, `)})`);
      if (input.ordner) bedingungen.push(eq(mailMails.ordner, input.ordner));
      if (input.nurUngelesene) bedingungen.push(eq(mailMails.gelesen, false));
      // Einheitlicher Filter (hat Vorrang vor richtung)
      const f = input.filter ?? input.richtung;
      if (f === "ungelesen") bedingungen.push(eq(mailMails.gelesen, false));
      else if (f === "gelesen") bedingungen.push(eq(mailMails.gelesen, true));
      else if (f === "markiert") bedingungen.push(eq(mailMails.markiert, true));
      else if (f === "gesendet") {
        bedingungen.push(or(like(mailMails.ordner, "%sent%"), like(mailMails.ordner, "%gesendet%")));
      } else if (f === "empfangen") {
        bedingungen.push(sql`${mailMails.ordner} NOT LIKE '%sent%' AND ${mailMails.ordner} NOT LIKE '%gesendet%'`);
      }
      if (input.von) bedingungen.push(sql`${mailMails.datum} >= ${input.von}`);
      if (input.bis) bedingungen.push(sql`${mailMails.datum} <= ${input.bis} 23:59:59`);
      if (input.q?.trim()) {
        // v1.22.0: Such-Operatoren + Empfänger + Anhang-Namen + Relevanzsortierung
        const { betreff, absenderName, absenderAdresse, empfaenger, textPlain, textHtml, anhaenge, gelesen, markiert, datum } = mailMails;
        const rest: string[] = [];
        const pushText = (feld: string, wert: string) => {
          const muster = `%${wert}%`;
          if (feld === "from") bedingungen.push(or(like(absenderName, muster), like(absenderAdresse, muster)));
          else if (feld === "to") bedingungen.push(like(empfaenger, muster));
          else if (feld === "betreff" || feld === "subject") bedingungen.push(like(betreff, muster));
          else if (feld === "text") bedingungen.push(or(like(textPlain, muster), like(textHtml, muster)));
        };
        for (const token of input.q.trim().split(/\s+/)) {
          const m = token.match(/^(from|to|betreff|subject|text|before|after):(.+)$/i);
          if (m) {
            const [, feld, wert] = m;
            if (feld.toLowerCase() === "before" && /^\d{4}-\d{2}-\d{2}$/.test(wert)) {
              bedingungen.push(sql`${datum} < ${wert}`);
            } else if (feld.toLowerCase() === "after" && /^\d{4}-\d{2}-\d{2}$/.test(wert)) {
              bedingungen.push(sql`${datum} >= ${wert}`);
            } else {
              pushText(feld.toLowerCase(), wert);
            }
          } else if (/^has:attachment$/i.test(token)) {
            bedingungen.push(sql`${anhaenge} IS NOT NULL AND ${anhaenge} NOT IN ('[]','null')`);
          } else if (/^is:unread$/i.test(token)) bedingungen.push(eq(gelesen, false));
          else if (/^is:read$/i.test(token)) bedingungen.push(eq(gelesen, true));
          else if (/^is:flagged$/i.test(token)) bedingungen.push(eq(markiert, true));
          else rest.push(token);
        }
        for (const wort of rest) {
          const muster = `%${wort}%`;
          bedingungen.push(or(
            like(betreff, muster),
            like(absenderName, muster),
            like(absenderAdresse, muster),
            like(empfaenger, muster),
            like(textPlain, muster),
            like(textHtml, muster),
            like(anhaenge, muster),
          ));
        }
        // Relevanz: exakte Feld-Treffer zuerst, dann Datum
        const q0 = `%${rest.join(" ") || input.q.trim()}%`;
        relevanz = sql`(CASE WHEN ${betreff} LIKE ${q0} THEN 4 WHEN ${absenderAdresse} LIKE ${q0} OR ${empfaenger} LIKE ${q0} THEN 3 WHEN ${absenderName} LIKE ${q0} THEN 2 WHEN ${textPlain} LIKE ${q0} OR ${anhaenge} LIKE ${q0} THEN 1 ELSE 0 END)`;
      }
      const seite = input.seite;
      const PRO_SEITE = 40;
      const rows = await db
        .select()
        .from(mailMails)
        .where(bedingungen.length ? and(...bedingungen) : undefined)
        .orderBy(
          ...(relevanz
            ? [desc(relevanz), desc(mailMails.datum), desc(mailMails.id)]
            : input.sortBy === "absender"
              ? [input.sortDir === "desc" ? desc(mailMails.absenderAdresse) : asc(mailMails.absenderAdresse)]
              : input.sortBy === "groesse"
                ? [input.sortDir === "desc" ? desc(sql`LENGTH(${mailMails.textPlain}) + LENGTH(${mailMails.textHtml})`) : asc(sql`LENGTH(${mailMails.textPlain}) + LENGTH(${mailMails.textHtml})`)]
                : input.sortDir === "asc"
                  ? [asc(mailMails.datum), asc(mailMails.id)]
                  : [desc(mailMails.datum), desc(mailMails.id)]),
        )
        .limit(PRO_SEITE)
        .offset((seite - 1) * PRO_SEITE);
      const [{ gesamt }] = await db
        .select({ gesamt: sql<string>`COUNT(*)` })
        .from(mailMails)
        .where(bedingungen.length ? and(...bedingungen) : undefined);
      // v1.22.7: gesendete Entwürfe (mail_entwuerfe.status=gesendet) MIT in die
      // Suche einbeziehen — sonst findet man nur empfangene Mails, nie eigene Versendungen.
      let entwuerfeGesendet: {
        id: number; betreff: string | null; empfaenger: string | null;
        cc: string | null; bcc: string | null; kontoId: number | null; quelle: string;
        updatedAt: Date; text: string | null; anhaenge: string | null;
      }[] = [];
      if (input.q?.trim() && seite === 1) {
        const { mailEntwuerfe } = await import("@db/schema");
        const eRows = await db
          .select()
          .from(mailEntwuerfe)
          .where(and(isNull(mailEntwuerfe.geloeschtAm), eq(mailEntwuerfe.status, "gesendet")))
          .orderBy(desc(mailEntwuerfe.updatedAt))
          .limit(30);
        entwuerfeGesendet = eRows.filter((e) => suchTreffer(e, input.q!.trim())).map((e) => ({
          id: e.id, betreff: e.betreff, empfaenger: e.empfaenger,
          cc: e.cc, bcc: e.bcc, kontoId: e.kontoId, quelle: e.quelle,
          updatedAt: e.updatedAt, text: e.text, anhaenge: e.anhaenge,
        }));
      }

      return {
        gesamt: Number(gesamt),
        seite,
        proSeite: PRO_SEITE,
        entwuerfeGesendet,
        mails: rows.map((m) => ({
          id: m.id,
          kontoId: m.kontoId,
          ordner: m.ordner,
          betreff: m.betreff,
          absenderName: m.absenderName,
          absenderAdresse: m.absenderAdresse,
          datum: m.datum,
          gelesen: m.gelesen,
          markiert: m.markiert,
          anzahlAnhaenge: metaLesen(m.anhaenge).length,
        })),
      };
    }),

  /** Einzelne Mail (Volltext + Anhang-Metadaten). */
  einzel: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.id) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      // Beim Oeffnen als gelesen markieren (lokal; Server-Flag bleibt unberuehrt)
      if (!m.gelesen) {
        await db.update(mailMails).set({ gelesen: true }).where(eq(mailMails.id, m.id));
      }
      return {
        ...m,
        gelesen: true,
        anhaengeMeta: metaLesen(m.anhaenge),
      };
    }),

  /** Gelesen/Markiert setzen. */
  markieren: authedQuery
    .input(z.object({ id: z.number(), gelesen: z.boolean().optional(), markiert: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      const patch: Record<string, unknown> = {};
      if (input.gelesen !== undefined) patch.gelesen = input.gelesen;
      if (input.markiert !== undefined) patch.markiert = input.markiert;
      await getDb().update(mailMails).set(patch).where(eq(mailMails.id, input.id));
      return { ok: true };
    }),

  /** Anhang herunterladen (aus dem Post Manager). */
  anhang: authedQuery
    .input(z.object({ mailId: z.number(), index: z.number().int().min(0) }))
    .query(async ({ input }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      const meta = metaLesen(m.anhaenge)[input.index] as { inhalt?: string; name?: string; mime?: string; postEingangId?: number | null } | undefined;
      if (!meta) throw new Error("Anhang nicht gefunden.");
      // 1) Inline-Inhalt (v1.21.10: kleine Anhänge liegen lokal vor)
      if (meta.inhalt) {
        return { dateiname: meta.name ?? "anhang", mime: meta.mime ?? "application/octet-stream", base64: meta.inhalt, postEingangId: null };
      }
      // 2) Post-Manager-Beleg (PDF/JPG/PNG)
      if (meta.postEingangId) {
        const beleg = await db.query.postEingang.findFirst({ where: eq(postEingang.id, meta.postEingangId) });
        if (beleg?.dateiInhalt) {
          return { dateiname: beleg.originalname, mime: beleg.mime, base64: beleg.dateiInhalt, postEingangId: meta.postEingangId };
        }
      }
      // 3) On-demand vom IMAP-Server nachladen (alte Mails) + persistieren
      const { ladeAnhangInhalt } = await import("./imapDienst");
      const r = await ladeAnhangInhalt(input.mailId, input.index);
      if (r) return { ...r, postEingangId: null };
      throw new Error("Anhang-Inhalt ist nicht verfügbar (weder lokal noch auf dem Server auffindbar).");
    }),

  /**
   * Mail als .eml exportieren (v1.21.9): vollständige MIME-Datei inkl. Anhängen —
   * zum Download und zum Drag-out in andere Programme (Explorer, Chats, Outlook).
   */
  eml: authedQuery
    .input(z.object({ mailId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);

      // Anhang-Inhalte auflösen: direkt im Meta (gesendete) oder über den Post Manager
      const anhaengeRoh = metaLesen(m.anhaenge) as { name: string; mime: string; postEingangId: number | null; inhalt?: string }[];
      const anhaenge = [] as { filename: string; content: Buffer; contentType: string }[];
      for (const a of anhaengeRoh) {
        let base64: string | null = a.inhalt ?? null;
        if (!base64 && a.postEingangId) {
          const beleg = await db.query.postEingang.findFirst({ where: eq(postEingang.id, a.postEingangId) });
          base64 = beleg?.dateiInhalt ?? null;
        }
        if (base64) {
          anhaenge.push({ filename: a.name, content: Buffer.from(base64, "base64"), contentType: a.mime });
        }
      }

      const MailComposer = (await import("nodemailer/lib/mail-composer/index.js")).default;
      const mail = new MailComposer({
        from: m.absenderAdresse ? `${(m.absenderName ?? "").replace(/"/g, "")} <${m.absenderAdresse}>` : undefined,
        to: m.empfaenger ?? undefined,
        subject: m.betreff ?? "(kein Betreff)",
        date: m.datum ?? new Date(),
        messageId: m.messageId ?? undefined,
        text: m.textPlain ?? "",
        html: m.textHtml ?? undefined,
        attachments: anhaenge,
      } as ConstructorParameters<typeof MailComposer>[0]);
      const roh = await new Promise<Buffer>((resolve, reject) => {
        mail.compile().build((err: Error | null, message: Buffer) => (err ? reject(err) : resolve(message)));
      });

      const name = (m.betreff || "mail").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
      return { dateiname: `${name}.eml`, mime: "message/rfc822", base64: roh.toString("base64") };
    }),

  /** Nur Signatur-Felder eines Kontos speichern (v1.22.1, Signatur-Fenster im Verfassen) —
   *  ohne die Abwesenheits-Einstellungen anzufassen. */
  signaturSpeichern: authedQuery
    .input(z.object({
      kontoId: z.number(),
      signaturNeu: z.string().optional(),
      signaturAntwort: z.string().optional(),
      signaturAktiv: z.boolean().optional(),
      signaturPosition: z.enum(["unten", "oben"]).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { emailKonten } = await import("@db/schema");
      const patch: Record<string, unknown> = {};
      if (input.signaturNeu !== undefined) patch.signaturNeu = input.signaturNeu;
      if (input.signaturAntwort !== undefined) patch.signaturAntwort = input.signaturAntwort;
      if (input.signaturAktiv !== undefined) patch.signaturAktiv = input.signaturAktiv;
      if (input.signaturPosition !== undefined) patch.signaturPosition = input.signaturPosition;
      if (Object.keys(patch).length === 0) throw new Error("Keine Signatur-Felder übergeben.");
      await getDb().update(emailKonten).set(patch).where(eq(emailKonten.id, input.kontoId));
      return { ok: true };
    }),

  /**
   * Mailtext übersetzen (v1.22.1): lokale LibreTranslate-Instanz, Cache in der DB.
   * Quelle: textPlain (sonst HTML → Lesetext). neu=true erzwingt Neuübersetzung.
   */
  uebersetzen: authedQuery
    .input(z.object({ mailId: z.number(), neu: z.boolean().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      if (m.uebersetzungDeutsch && !input.neu) {
        return { uebersetzung: m.uebersetzungDeutsch, gecached: true };
      }
      const { htmlZuLesetext, uebersetzeText, erkenneSprache } = await import("./lib/uebersetzen");
      const quelltext = (m.textPlain?.trim() ? m.textPlain : m.textHtml ? htmlZuLesetext(m.textHtml) : "").slice(0, 15000);
      if (!quelltext.trim()) throw new Error("Kein Text zum Übersetzen vorhanden.");
      const sprache = erkenneSprache(quelltext);
      const r = await uebersetzeText(quelltext, "de", "auto");
      if (!r.ok || !r.text) throw new Error(r.fehler ?? "Übersetzung fehlgeschlagen.");
      await db
        .update(mailMails)
        .set({ uebersetzungDeutsch: r.text, uebersetzungAm: new Date() })
        .where(eq(mailMails.id, input.mailId));
      return { uebersetzung: r.text, gecached: false, quellSprache: sprache };
    }),

  /**
   * Chunk-Übersetzung (#241): einzelner Absatz-Block (≤1200 Zeichen) übersetzen.
   * Die UI ruft die Chunks sequentiell ab und zeigt Fortschritt (Teil x/y) —
   * auch sehr lange Mails kommen auf langsamer Hardware ans Ziel.
   */
  uebersetzenChunk: authedQuery
    .input(z.object({ mailId: z.number(), index: z.number().int().min(0) }))
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      const { htmlZuLesetext, chunkAbsaetze, uebersetzeText } = await import("./lib/uebersetzen");
      const quelltext = (m.textPlain?.trim() ? m.textPlain : m.textHtml ? htmlZuLesetext(m.textHtml) : "").slice(0, 15000);
      if (!quelltext.trim()) throw new Error("Kein Text zum Übersetzen vorhanden.");
      const chunks = chunkAbsaetze(quelltext);
      if (input.index >= chunks.length) throw new Error(`index ${input.index} >= ${chunks.length} Chunks.`);
      const r = await uebersetzeText(chunks[input.index], "de", "auto");
      if (!r.ok || !r.text) throw new Error(r.fehler ?? "Chunk-Übersetzung fehlgeschlagen.");
      return {
        index: input.index,
        anzahl: chunks.length,
        text: r.text,
        gekuerzt: quelltext.length >= 15000,
      };
    }),

  /** Finale Übersetzung nach Chunk-Loop speichern (#241). */
  uebersetzenFinal: authedQuery
    .input(z.object({ mailId: z.number(), volltext: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      await db
        .update(mailMails)
        .set({ uebersetzungDeutsch: input.volltext.slice(0, 2_000_000), uebersetzungAm: new Date() })
        .where(eq(mailMails.id, input.mailId));
      return { ok: true };
    }),

  /** Manueller Sync eines Kontos. */
  syncJetzt: authedQuery
    .input(z.object({ kontoId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { synchronisiereKonto } = await import("./imapDienst");
      return synchronisiereKonto(input.kontoId);
    }),

  /** Mail verfassen/versenden (mit Signatur). */
  versenden: authedQuery
    .input(
      z.object({
        empfaenger: z.array(z.string().email()).min(1),
        cc: z.array(z.string().email()).optional(),
        bcc: z.array(z.string().email()).optional(),
        betreff: z.string().min(1).max(500),
        text: z.string().min(1),
        html: z.string().optional(),
        anhaenge: z.array(z.object({ dateiname: z.string(), base64: z.string(), mime: z.string() })).optional(),
        inReplyTo: z.string().nullish(),
        references: z.string().nullish(),
        mitSignatur: z.boolean().default(true),
        kontoId: z.number().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (input.kontoId) await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { versendeMail } = await import("./lib/mailVersand");
      const r = await versendeMail(input);
      if (!r.ok) throw new Error(`Versand fehlgeschlagen: ${r.fehler}`);
      return { ok: true };
    }),

  /** Empfänger-Vorschlaege (Kunden + bisherige Korrespondenten). */
  kontakte: authedQuery
    .input(z.object({ q: z.string().optional() }))
    .query(async ({ input }) => {
      const db = getDb();
      const q = input.q?.trim().toLowerCase() ?? "";
      // v1.22.7: Vorschläge aus ALLEM (Kartei, Kunden, Lieferanten, Mail-Historie),
      // dedupliziert nach E-Mail und sortiert nach Mail-Häufigkeit + Name.
      const { mailEntwuerfe } = await import("@db/schema");
      const [kartei, kunden, lieferanten, mails, entwuerfe] = await Promise.all([
        db.query.kontakte.findMany(),
        db.query.customers.findMany(),
        db.query.suppliers.findMany(),
        db.select({ name: mailMails.absenderName, email: mailMails.absenderAdresse }).from(mailMails),
        db.select({ empfaenger: mailEntwuerfe.empfaenger }).from(mailEntwuerfe),
      ]);

      const haeufigkeit = new Map<string, number>();
      const zaehlen = (email: string | null | undefined) => {
        if (!email) return;
        const key = email.toLowerCase();
        haeufigkeit.set(key, (haeufigkeit.get(key) ?? 0) + 1);
      };
      for (const m of mails) zaehlen(m.email);
      for (const e of entwuerfe) {
        for (const addr of (e.empfaenger ?? "").split(",")) zaehlen(addr.trim());
      }

      type Vorschlag = { name: string; email: string; quelle: string };
      const alle: Vorschlag[] = [
        ...kartei.map((k) => ({ name: k.name, email: k.email, quelle: "kartei" })),
        ...kunden.filter((k) => k.email).map((k) => ({ name: k.name, email: k.email!, quelle: "kunde" })),
        ...lieferanten.filter((l) => l.email).map((l) => ({ name: l.name, email: l.email!, quelle: "lieferant" })),
        ...mails.filter((m) => m.email).map((m) => ({ name: m.name ?? m.email!, email: m.email!, quelle: "mail" })),
      ];
      const beste = new Map<string, Vorschlag>();
      for (const v of alle) {
        const key = v.email.toLowerCase();
        const passt = !q || v.name.toLowerCase().includes(q) || key.includes(q);
        if (!passt) continue;
        if (!beste.has(key)) beste.set(key, v);
      }
      return [...beste.values()]
        .sort((a, b) => (haeufigkeit.get(b.email.toLowerCase()) ?? 0) - (haeufigkeit.get(a.email.toLowerCase()) ?? 0)
          || a.name.localeCompare(b.name))
        .slice(0, 20);
    }),

  /** Mail/Anhang als Eingangsbeleg anlegen (Buchhaltungs-Kurzweg). */
  alsBeleg: authedQuery
    .input(z.object({ mailId: z.number(), anhangIndex: z.number().int().min(0).optional() }))
    .mutation(({ input }) => import("./lib/mailBeleg").then((m) => m.alsBelegIntern(input.mailId, input.anhangIndex))),

  /** Auto-Routing-Regeln: CRUD. */
  regeln: authedQuery.query(async () => {
    const { mailRegeln } = await import("@db/schema");
    const { asc } = await import("drizzle-orm");
    return getDb().select().from(mailRegeln).orderBy(asc(mailRegeln.prio));
  }),

  regelAnlegen: authedQuery
    .input(
      z.object({
        pattern: z.string().min(1).max(500),
        feld: z.enum(["absender", "betreff"]).default("absender"),
        postTyp: z.enum(["rechnung", "sonstiges"]).default("rechnung"),
        kategorieId: z.number().nullable().optional(),
        prio: z.number().int().min(1).max(999).default(10),
      }),
    )
    .mutation(async ({ input }) => {
      const { mailRegeln } = await import("@db/schema");
      const [{ id }] = await getDb().insert(mailRegeln).values(input).$returningId();
      return { ok: true, id };
    }),

  regelLoeschen: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const { mailRegeln } = await import("@db/schema");
      await getDb().delete(mailRegeln).where(eq(mailRegeln.id, input.id));
      return { ok: true };
    }),

  regelUmschalten: authedQuery
    .input(z.object({ id: z.number(), aktiv: z.boolean() }))
    .mutation(async ({ input }) => {
      const { mailRegeln } = await import("@db/schema");
      await getDb().update(mailRegeln).set({ aktiv: input.aktiv }).where(eq(mailRegeln.id, input.id));
      return { ok: true };
    }),

  /** Entwürfe beim Verfassen. */
  entwuerfe: authedQuery.query(async () => {
    const { mailEntwuerfe } = await import("@db/schema");
    const { desc, isNull, ne, and } = await import("drizzle-orm");
    // v1.21.7: Papierkorb-Einträge und versendete Entwürfe haben eigene Listen
    return getDb()
      .select()
      .from(mailEntwuerfe)
      .where(and(isNull(mailEntwuerfe.geloeschtAm), ne(mailEntwuerfe.status, "gesendet")))
      .orderBy(desc(mailEntwuerfe.updatedAt))
      .limit(40);
  }),

  /** Versendete Entwürfe (v1.21.7): bleiben als Versand-Beleg erhalten — nichts geht mehr verloren. */
  entwuerfeGesendet: authedQuery.query(async () => {
    const { mailEntwuerfe } = await import("@db/schema");
    const { desc, isNull, eq, and } = await import("drizzle-orm");
    return getDb()
      .select()
      .from(mailEntwuerfe)
      .where(and(isNull(mailEntwuerfe.geloeschtAm), eq(mailEntwuerfe.status, "gesendet")))
      .orderBy(desc(mailEntwuerfe.updatedAt))
      .limit(20);
  }),

  /** Einzelner Entwurf (v1.21.5: gelöstes Browser-Fenster lädt daraus). */
  entwurfEinzel: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const { mailEntwuerfe } = await import("@db/schema");
      const e = await getDb().query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, input.id) });
      if (!e) throw new Error("Entwurf nicht gefunden.");
      return e;
    }),

  entwurfSpeichern: authedQuery
    .input(
      z.object({
        id: z.number().optional(),
        empfaenger: z.string().max(500).optional(),
        cc: z.string().max(500).optional(),
        bcc: z.string().max(500).optional(),
        kontoId: z.number().optional(),
        betreff: z.string().max(500).optional(),
        text: z.string().optional(),
        anhaenge: z.array(z.object({ dateiname: z.string(), base64: z.string(), mime: z.string() })).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const { mailEntwuerfe } = await import("@db/schema");
      const db = getDb();
      const werte = {
        empfaenger: input.empfaenger ?? null,
        cc: input.cc ?? null,
        bcc: input.bcc ?? null,
        kontoId: input.kontoId ?? null,
        betreff: input.betreff ?? null,
        text: input.text ?? null,
        anhaenge: input.anhaenge?.length ? JSON.stringify(input.anhaenge) : null,
      };
      if (input.id) {
        await db.update(mailEntwuerfe).set(werte).where(eq(mailEntwuerfe.id, input.id));
        return { ok: true, id: input.id };
      }
      const [{ id }] = await db.insert(mailEntwuerfe).values(werte).$returningId();
      return { ok: true, id };
    }),

  entwurfLoeschen: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const { mailEntwuerfe } = await import("@db/schema");
      // v1.21.7: weiches Löschen — Entwürfe landen im Papierkorb statt im Nirgendwo
      await getDb().update(mailEntwuerfe).set({ geloeschtAm: new Date() }).where(eq(mailEntwuerfe.id, input.id));
      return { ok: true, papierkorb: true };
    }),

  /**
   * Ausgang-Zwischenpforte: Entwurf SOFORT aus der Liste nehmen (status=ausgang,
   * kein Doppelklick möglich), dann versenden. Erfolg → Zeile weg.
   * Fehler → bleibt im Ausgang (mit Fehlertext + Erneut-versuchen).
   */
  entwurfSenden: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const { mailEntwuerfe, companySettings } = await import("@db/schema");
      const db = getDb();
      const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, input.id) });
      if (!e) throw new Error("Entwurf nicht gefunden.");
      // Undo-Send: konfigurierte Verzögerung → die Queue versendet erst danach
      const einst = await db.query.companySettings.findFirst({ where: eq(companySettings.id, 1) });
      const undoSek = einst?.undoSendeSekunden ?? 0;
      const sendenAm = undoSek > 0 ? new Date(Date.now() + undoSek * 1000) : null;
      await db
        .update(mailEntwuerfe)
        .set({ status: "ausgang", versandVersuchAm: new Date(), versandFehler: null, geplantesSendenAm: sendenAm })
        .where(eq(mailEntwuerfe.id, input.id));
      if (sendenAm) return { ok: true, verzoegert: true, sendenAm };
      const { sendeEntwurf } = await import("./lib/entwurfQueue");
      return sendeEntwurf(input.id);
    }),

  /** Senden-Später: Entwurf in den Ausgang mit Wunsch-Zeitpunkt (Queue holt ihn ab). */
  entwurfPlanen: authedQuery
    .input(z.object({ id: z.number(), sendenAm: z.string().datetime({ local: true }) }))
    .mutation(async ({ input }) => {
      const { mailEntwuerfe } = await import("@db/schema");
      const db = getDb();
      const e = await db.query.mailEntwuerfe.findFirst({ where: eq(mailEntwuerfe.id, input.id) });
      if (!e) throw new Error("Entwurf nicht gefunden.");
      const wann = new Date(input.sendenAm);
      if (Number.isNaN(wann.getTime())) throw new Error("Ungültige Zeit.");
      await db
        .update(mailEntwuerfe)
        .set({ status: "ausgang", versandVersuchAm: new Date(), versandFehler: null, geplantesSendenAm: wann })
        .where(eq(mailEntwuerfe.id, input.id));
      return { ok: true, sendenAm: wann };
    }),

  /** Ausgang → zurück in die Entwürfe (Fehler korrigieren ODER Undo-Send/Planung stornieren). */
  ausgangZurueck: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const { mailEntwuerfe } = await import("@db/schema");
      await getDb()
        .update(mailEntwuerfe)
        .set({ status: "entwurf", versandFehler: null, geplantesSendenAm: null })
        .where(eq(mailEntwuerfe.id, input.id));
      return { ok: true };
    }),

  // ── Postfach-Ordner verwalten (Nutzer: erstellen/umbenennen/löschen) ──────
  ordnerErstellen: authedQuery
    .input(z.object({ kontoId: z.number(), name: z.string().min(1).max(120) }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { erstelleOrdner } = await import("./imapDienst");
      const r = await erstelleOrdner(input.kontoId, input.name);
      if (!r.ok) throw new Error(r.fehler);
      return r;
    }),

  ordnerUmbenennen: authedQuery
    .input(z.object({ kontoId: z.number(), alt: z.string().min(1), neu: z.string().min(1).max(120) }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { benenneOrdnerUm } = await import("./imapDienst");
      const r = await benenneOrdnerUm(input.kontoId, input.alt, input.neu);
      if (!r.ok) throw new Error(r.fehler);
      return r;
    }),

  ordnerLoeschen: authedQuery
    .input(z.object({ kontoId: z.number(), name: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { loescheOrdner } = await import("./imapDienst");
      const r = await loescheOrdner(input.kontoId, input.name);
      if (!r.ok) throw new Error(r.fehler);
      return r;
    }),

  /** Gelesen-Status einer Mail setzen (Kontextmenü #128). */
  gelesenSetzen: authedQuery
    .input(z.object({ mailId: z.number(), gelesen: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const { mailMails } = await import("@db/schema");
      const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      await getDb().update(mailMails).set({ gelesen: input.gelesen }).where(eq(mailMails.id, input.mailId));
      return { ok: true, gelesen: input.gelesen };
    }),

  /** Mail in anderen IMAP-Ordner verschieben (Kontextmenü #128). */
  mailVerschieben: authedQuery
    .input(z.object({ mailId: z.number(), ordner: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      const { mailMails } = await import("@db/schema");
      const db = getDb();
      const m = await db.query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      const { verschiebeMail } = await import("./imapDienst");
      const r = await verschiebeMail(m.kontoId, m.ordner, m.uid, input.ordner);
      if (!r.ok) throw new Error(r.fehler);
      // v1.21.11 (#197): lokale UID-Kollision heilen statt DB-Unique-Fehler
      const { verschiebeMailLokal } = await import("./lib/mailVerschieben");
      const lokal = await verschiebeMailLokal(m, input.ordner);
      if (!lokal.ok) throw new Error(lokal.fehler);
      return { ok: true, ordner: input.ordner, zusammengefuehrt: lokal.zusammengefuehrt ?? false };
    }),

  /** Mail löschen — greift der Notfall-Loeschordner (Einstellungen), sonst hart. */
  mailLoeschen: authedQuery
    .input(z.object({ mailId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const { mailMails } = await import("@db/schema");
      const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, input.mailId) });
      if (!m) throw new Error("Mail nicht gefunden.");
      await pruefeSichtbarkeit(ctx.user, m.kontoId);
      // v1.21.7: WEICHES Löschen in den Papierkorb (Retention papierkorb_tage).
      // Erst „Endgültig löschen" im Papierkorb ruft loescheMailNotfall (IMAP + DB).
      await getDb()
        .update(mailMails)
        .set({ geloeschtAm: new Date() })
        .where(eq(mailMails.id, input.mailId));
      return { ok: true, papierkorb: true };
    }),

  /** Papierkorb: weich gelöschte Mails + Entwürfe (v1.21.7). */
  papierkorb: authedQuery.query(async ({ ctx }) => {
    const { mailEntwuerfe } = await import("@db/schema");
    const sichtbar = await sichtbareKontoIds(ctx.user);
    const bedingungen = [sql`${mailMails.geloeschtAm} IS NOT NULL`];
    if (sichtbar) bedingungen.push(sql`${mailMails.kontoId} IN (${sql.join(sichtbar.map((i) => sql`${i}`), sql`, `)})`);
    const mails = await getDb()
      .select({ id: mailMails.id, betreff: mailMails.betreff, absenderName: mailMails.absenderName, datum: mailMails.datum, geloeschtAm: mailMails.geloeschtAm })
      .from(mailMails)
      .where(and(...bedingungen))
      .orderBy(desc(mailMails.geloeschtAm))
      .limit(200);
    const entwuerfe = await getDb()
      .select({ id: mailEntwuerfe.id, betreff: mailEntwuerfe.betreff, empfaenger: mailEntwuerfe.empfaenger, updatedAt: mailEntwuerfe.updatedAt, geloeschtAm: mailEntwuerfe.geloeschtAm })
      .from(mailEntwuerfe)
      .where(sql`${mailEntwuerfe.geloeschtAm} IS NOT NULL`)
      .orderBy(desc(mailEntwuerfe.geloeschtAm))
      .limit(100);
    return {
      mails: mails.map((m) => ({ ...m, typ: "mail" as const })),
      entwuerfe: entwuerfe.map((e) => ({ ...e, typ: "entwurf" as const })),
    };
  }),

  /** Wiederherstellen aus dem Papierkorb (Mail oder Entwurf). */
  wiederherstellen: authedQuery
    .input(z.object({ typ: z.enum(["mail", "entwurf"]), id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (input.typ === "mail") {
        const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, input.id) });
        if (!m) throw new Error("Mail nicht gefunden.");
        await pruefeSichtbarkeit(ctx.user, m.kontoId);
        await getDb().update(mailMails).set({ geloeschtAm: null }).where(eq(mailMails.id, input.id));
      } else {
        const { mailEntwuerfe } = await import("@db/schema");
        await getDb().update(mailEntwuerfe).set({ geloeschtAm: null }).where(eq(mailEntwuerfe.id, input.id));
      }
      return { ok: true };
    }),

  /** Endgültig löschen (Mail: IMAP + lokal via Notfall-Pfad; Entwurf: DB-Delete). */
  endgueltigLoeschen: authedQuery
    .input(z.object({ typ: z.enum(["mail", "entwurf"]), id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (input.typ === "mail") {
        const m = await getDb().query.mailMails.findFirst({ where: eq(mailMails.id, input.id) });
        if (!m) throw new Error("Mail nicht gefunden.");
        await pruefeSichtbarkeit(ctx.user, m.kontoId);
        const { loescheMailNotfall } = await import("./imapDienst");
        const r = await loescheMailNotfall(input.id);
        if (!r.ok) throw new Error(r.fehler);
        return { ok: true };
      }
      const { mailEntwuerfe } = await import("@db/schema");
      await getDb().delete(mailEntwuerfe).where(eq(mailEntwuerfe.id, input.id));
      return { ok: true };
    }),

  // ── Textbausteine (Kürzel + TAB im Editor) ─────────────────────────────────
  bausteine: authedQuery.query(async () => {
    const { mailBausteine } = await import("@db/schema");
    const { asc } = await import("drizzle-orm");
    return getDb().select().from(mailBausteine).orderBy(asc(mailBausteine.kuerzel));
  }),

  bausteinAnlegen: authedQuery
    .input(z.object({
      kuerzel: z.string().trim().min(1).max(40).regex(/^[\w-]+$/, "Nur Buchstaben/Zahlen/-/_"),
      titel: z.string().trim().min(1).max(120),
      inhalt: z.string().min(1),
    }))
    .mutation(async ({ input }) => {
      const { mailBausteine } = await import("@db/schema");
      const vorhanden = await getDb().query.mailBausteine.findFirst({ where: eq(mailBausteine.kuerzel, input.kuerzel) });
      if (vorhanden) throw new Error(`Kürzel „${input.kuerzel}" existiert bereits.`);
      const [{ id }] = await getDb().insert(mailBausteine).values(input).$returningId();
      return { ok: true, id };
    }),

  bausteinLoeschen: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const { mailBausteine } = await import("@db/schema");
      await getDb().delete(mailBausteine).where(eq(mailBausteine.id, input.id));
      return { ok: true };
    }),

  /** Pro-Konto-Einstellungen: Signaturen (neu/Antwort) + Abwesenheitsnotiz. */
  kontoOptionen: authedQuery
    .input(z.object({
      kontoId: z.number(),
      signaturNeu: z.string().optional(),
      signaturAntwort: z.string().optional(),
      signaturAktiv: z.boolean().optional(),
      signaturPosition: z.enum(["unten", "oben"]).optional(),
      abwesenheitAktiv: z.boolean(),
      abwesenheitVon: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      abwesenheitBis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      abwesenheitText: z.string().optional(),
      abwesenheitNurKontakte: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await pruefeSichtbarkeit(ctx.user, input.kontoId);
      const { emailKonten } = await import("@db/schema");
      await getDb()
        .update(emailKonten)
        .set({
          signaturNeu: input.signaturNeu ?? null,
          signaturAntwort: input.signaturAntwort ?? null,
          signaturAktiv: input.signaturAktiv ?? true,
          signaturPosition: input.signaturPosition ?? "unten",
          abwesenheitAktiv: input.abwesenheitAktiv,
          abwesenheitVon: input.abwesenheitVon ?? null,
          abwesenheitBis: input.abwesenheitBis ?? null,
          abwesenheitText: input.abwesenheitText ?? null,
          abwesenheitNurKontakte: input.abwesenheitNurKontakte ?? false,
        })
        .where(eq(emailKonten.id, input.kontoId));
      return { ok: true };
    }),
});

/** Suchtreffer für gesendete Entwürfe (v1.22.7): Operatoren-Teilmenge (to/betreff/text)
 *  + Freitext über Empfänger, Betreff, Inhalt und Anhang-Namen (UND-Verknüpfung). */
function suchTreffer(
  e: { empfaenger: string | null; betreff: string | null; text: string | null; anhaenge: string | null },
  q: string,
): boolean {
  const werte = [e.empfaenger, e.betreff, e.text, e.anhaenge].map((x) => (x ?? "").toLowerCase());
  return q.toLowerCase().split(/\s+/).every((token) => {
    const m = token.match(/^(to|betreff|subject|text):(.+)$/i);
    if (m) {
      const [, feld, wert] = m;
      if (feld === "to") return werte[0].includes(wert);
      if (feld === "betreff" || feld === "subject") return werte[1].includes(wert);
      if (feld === "text") return werte[2].includes(wert) || werte[3].includes(wert);
    }
    if (/^has:attachment$/i.test(token)) return Boolean(e.anhaenge && e.anhaenge !== "[]" && e.anhaenge !== "null");
    if (/^is:/i.test(token)) return true;
    if (/^(from|before|after):/i.test(token)) return true; // bei Entwürfen nicht einschränkend
    return werte.some((w) => w.includes(token));
  });
}
