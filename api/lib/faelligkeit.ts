import { tageAddieren } from "./datum";

/** Exakte Auswahl hat Vorrang; sonst bleibt die bisherige Tage-Regel erhalten. */
export function faelligkeitFuerEntwurf(heute: string, zielTage: number, exakt?: string): string {
  if (exakt === undefined || exakt === "") return tageAddieren(heute, zielTage);
  const geparst = new Date(`${exakt}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exakt) || Number.isNaN(geparst.getTime()) || geparst.toISOString().slice(0, 10) !== exakt) {
    throw new Error("Fälligkeitsdatum im Format JJJJ-MM-TT nötig.");
  }
  return exakt;
}
