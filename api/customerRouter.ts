import { z } from "zod";
import { authedQuery, createRouter } from "./middleware";
import { kontaktAktualisieren, kundeFinden, kundeSpeichern, listeKunden } from "./lib/kontaktstamm";

const customerInput = z.object({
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
  zahlungszielTage: z.number().int().min(0).max(120).nullable().optional(),
  debitornummer: z.number().int().nullable().optional(),
  notizen: z.string().nullable().optional(),
});

export const customerRouter = createRouter({
  list: authedQuery
    .input(z.object({ suche: z.string().optional(), inklArchivierte: z.boolean().optional() }).optional())
    .query(async ({ input }) => listeKunden(input?.suche, input?.inklArchivierte ?? false)),

  get: authedQuery.input(z.object({ id: z.number() })).query(async ({ input }) => {
    return (await kundeFinden(input.id)) ?? null;
  }),

  create: authedQuery.input(customerInput).mutation(async ({ input }) => {
    const k = await kundeSpeichern(input);
    return { id: k.id, kontaktId: k.kontaktId };
  }),

  update: authedQuery
    .input(z.object({ id: z.number(), data: customerInput }))
    .mutation(async ({ input }) => {
      await kundeSpeichern(input.data, input.id);
      return { ok: true };
    }),

  setArchiviert: authedQuery
    .input(z.object({ id: z.number(), archiviert: z.boolean() }))
    .mutation(async ({ input }) => {
      const k = await kundeFinden(input.id);
      if (!k) throw new Error("Kunde nicht gefunden.");
      await kontaktAktualisieren(k.kontaktId, { archiviert: input.archiviert });
      return { ok: true };
    }),
});
