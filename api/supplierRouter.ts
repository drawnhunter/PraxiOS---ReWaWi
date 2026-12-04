import { z } from "zod";
import { authedQuery, createRouter } from "./middleware";
import { kontaktAktualisieren, lieferantFinden, lieferantSpeichern, listeLieferanten } from "./lib/kontaktstamm";

const supplierInput = z.object({
  name: z.string().min(1),
  vorname: z.string().nullable().optional(),
  zusatz: z.string().nullable().optional(),
  strasse: z.string().min(1),
  hausnummer: z.string().nullable().optional(),
  plz: z.string().min(1),
  ort: z.string().min(1),
  land: z.string().default("Deutschland"),
  email: z.string().nullable().optional(),
  telefon: z.string().nullable().optional(),
  ustIdNr: z.string().nullable().optional(),
  notizen: z.string().nullable().optional(),
  kategorieId: z.number().nullable().optional(),
  kreditornummer: z.number().int().nullable().optional(),
});

export const supplierRouter = createRouter({
  list: authedQuery
    .input(z.object({ suche: z.string().optional(), inklArchivierte: z.boolean().optional() }).optional())
    .query(async ({ input }) => listeLieferanten(input?.suche, input?.inklArchivierte ?? false)),

  get: authedQuery.input(z.object({ id: z.number() })).query(async ({ input }) => {
    return (await lieferantFinden(input.id)) ?? null;
  }),

  create: authedQuery.input(supplierInput).mutation(async ({ input }) => {
    const l = await lieferantSpeichern(input);
    return { id: l.id, kontaktId: l.kontaktId };
  }),

  update: authedQuery
    .input(z.object({ id: z.number(), data: supplierInput }))
    .mutation(async ({ input }) => {
      await lieferantSpeichern(input.data, input.id);
      return { ok: true };
    }),

  setArchiviert: authedQuery
    .input(z.object({ id: z.number(), archiviert: z.boolean() }))
    .mutation(async ({ input }) => {
      const l = await lieferantFinden(input.id);
      if (!l) throw new Error("Lieferant nicht gefunden.");
      await kontaktAktualisieren(l.kontaktId, { archiviert: input.archiviert });
      return { ok: true };
    }),
});
