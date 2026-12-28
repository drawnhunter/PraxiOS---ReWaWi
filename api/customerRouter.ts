import { z } from "zod";
import { authedQuery, createRouter } from "./middleware";
import { kontaktAktualisieren, kundeFinden, kundeSpeichern, listeKunden, normalisiereEmail, normalisiereName } from "./lib/kontaktstamm";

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

  /** Read-only Dublettenprüfung (#268): keine automatische ID-/Beleg-Migration. */
  duplikate: authedQuery.query(async () => {
    const kunden = await listeKunden(undefined, true);
    const gruppen = new Map<string, { grund: string; kunden: typeof kunden }>();
    for (const k of kunden) {
      const kriterien = [
        ...(normalisiereEmail(k.email) ? [{ grund: "E-Mail", wert: normalisiereEmail(k.email)! }] : []),
        ...(k.plz ? [{ grund: "Name + PLZ", wert: `${normalisiereName(k.name)}|${k.plz.trim()}` }] : []),
      ];
      for (const kriterium of kriterien) {
        const key = `${kriterium.grund}:${kriterium.wert}`;
        const gruppe = gruppen.get(key) ?? { grund: kriterium.grund, kunden: [] as typeof kunden };
        if (!gruppe.kunden.some((x) => x.id === k.id)) gruppe.kunden.push(k);
        gruppen.set(key, gruppe);
      }
    }
    return [...gruppen.values()]
      .filter((g) => g.kunden.length > 1)
      .map((g) => ({
        grund: g.grund,
        kunden: g.kunden.map((k) => ({ id: k.id, kontaktId: k.kontaktId, name: k.name, plz: k.plz, ort: k.ort, email: k.email, archiviert: k.archiviert })),
      }));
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
