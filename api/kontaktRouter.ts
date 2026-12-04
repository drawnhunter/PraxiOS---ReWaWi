// ── Kontaktstamm: Kartei, Kunden/Lieferanten und Mehradressen ──────────────
import { z } from "zod";
import { adminQuery, authedQuery, createRouter } from "./middleware";
import { getDb } from "./queries/connection";
import { kontakte, kontaktAdressen } from "@db/schema";
import { and, asc, eq, like, or } from "drizzle-orm";
import { extrahiereKandidaten, uebernehmeKandidaten } from "./lib/kontaktExtraktion";
import { kontaktAktualisieren, kontaktAnlegen } from "./lib/kontaktstamm";

const kontaktInput = z.object({
  typ: z.enum(["kontakt", "kunde", "lieferant", "beides"]).default("kontakt"),
  name: z.string().min(1).max(255),
  vorname: z.string().max(255).nullable().optional(),
  zusatz: z.string().max(255).nullable().optional(),
  email: z.string().email().max(320).nullable().optional(),
  telefon: z.string().max(60).nullable().optional(),
  firma: z.string().max(255).nullable().optional(),
  strasse: z.string().max(255).nullable().optional(),
  hausnummer: z.string().max(30).nullable().optional(),
  plz: z.string().max(20).nullable().optional(),
  ort: z.string().max(100).nullable().optional(),
  land: z.string().max(100).nullable().optional(),
  ustIdNr: z.string().max(50).nullable().optional(),
  zahlungszielTage: z.number().int().min(0).max(120).nullable().optional(),
  kategorieId: z.number().int().nullable().optional(),
  debitornummer: z.number().int().nullable().optional(),
  kreditornummer: z.number().int().nullable().optional(),
  bemerkung: z.string().nullable().optional(),
  archiviert: z.boolean().optional(),
});

const adresseInput = z.object({
  kontaktId: z.number().int(),
  bezeichnung: z.string().min(1).max(100).default("Weitere Adresse"),
  name: z.string().max(255).nullable().optional(),
  zusatz: z.string().max(255).nullable().optional(),
  strasse: z.string().min(1).max(255),
  hausnummer: z.string().max(30).nullable().optional(),
  plz: z.string().min(1).max(20),
  ort: z.string().min(1).max(100),
  land: z.string().max(100).default("Deutschland"),
  bemerkung: z.string().nullable().optional(),
});

export const kontaktUpdateInput = kontaktInput.partial().extend({
  id: z.number().int(),
  // Ohne diesen Override würde der Anlege-Default „kontakt“ auch bei
  // Teil-Updates (z. B. Reaktivieren) eingesetzt und Rollen blockieren.
  typ: z.enum(["kontakt", "kunde", "lieferant", "beides"]).optional(),
});

export const kontaktRouter = createRouter({
  liste: authedQuery
    .input(z.object({
      q: z.string().optional(),
      typ: z.enum(["kontakt", "kunde", "lieferant", "beides"]).optional(),
      inklArchivierte: z.boolean().optional(),
    }).optional())
    .query(async ({ input }) => {
      const q = input?.q?.trim();
      const bedingungen = [];
      if (q) {
        bedingungen.push(or(
          like(kontakte.name, `%${q}%`),
          like(kontakte.vorname, `%${q}%`),
          like(kontakte.email, `%${q}%`),
          like(kontakte.firma, `%${q}%`),
          like(kontakte.ort, `%${q}%`),
          like(kontakte.bemerkung, `%${q}%`),
        ));
      }
      if (input?.typ) bedingungen.push(eq(kontakte.typ, input.typ));
      if (!input?.inklArchivierte) bedingungen.push(eq(kontakte.archiviert, false));
      return getDb().select().from(kontakte)
        .where(bedingungen.length ? and(...bedingungen) : undefined)
        .orderBy(asc(kontakte.name), asc(kontakte.id));
    }),

  anlegen: authedQuery.input(kontaktInput).mutation(async ({ input }) => {
    const k = await kontaktAnlegen(input);
    return { id: k.id, kundenId: k.kundenId, lieferantId: k.lieferantId };
  }),

  aktualisieren: authedQuery
    .input(kontaktUpdateInput)
    .mutation(async ({ input }) => {
      const { id, ...daten } = input;
      await kontaktAktualisieren(id, daten);
      return { ok: true, id };
    }),

  /** GoBD-/Referenzschutz: Stammkontakte werden archiviert, nicht hart gelöscht. */
  loeschen: authedQuery.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
    await kontaktAktualisieren(input.id, { archiviert: true });
    return { ok: true, archiviert: true };
  }),

  adressen: authedQuery.input(z.object({ kontaktId: z.number().int() })).query(async ({ input }) => {
    return getDb().select().from(kontaktAdressen)
      .where(eq(kontaktAdressen.kontaktId, input.kontaktId))
      .orderBy(asc(kontaktAdressen.id));
  }),

  adresseAnlegen: authedQuery.input(adresseInput).mutation(async ({ input }) => {
    const kontakt = await getDb().query.kontakte.findFirst({ where: eq(kontakte.id, input.kontaktId) });
    if (!kontakt) throw new Error("Kontakt nicht gefunden.");
    const [neu] = await getDb().insert(kontaktAdressen).values(input).$returningId();
    return { id: neu.id };
  }),

  adresseLoeschen: authedQuery.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
    await getDb().delete(kontaktAdressen).where(eq(kontaktAdressen.id, input.id));
    return { ok: true };
  }),

  /** Extraktion: Vorschau (nichts wird geschrieben) — KI/Mensch kuratiert danach. */
  extraktionVorschau: authedQuery
    .input(z.object({ kontoId: z.number().optional() }))
    .query(async ({ input }) => {
      const kandidaten = await extrahiereKandidaten(input.kontoId);
      return {
        anzahl: kandidaten.length,
        neu: kandidaten.filter((k) => !k.bereitsVorhanden).length,
        kandidaten,
      };
    }),

  extraktionUebernehmen: adminQuery
    .input(z.object({
      kandidaten: z.array(z.object({ email: z.string().email(), name: z.string().min(1).max(255) }))
        .min(1).max(500),
    }))
    .mutation(async ({ input }) => uebernehmeKandidaten(input.kandidaten)),
});
