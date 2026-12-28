/** Fachschutz beim Empfängerwechsel (#268): neue ID braucht passenden Stamm. */
export function pruefeEmpfaengerwechsel(
  bisherigeId: number,
  neueId: number,
  nameImBeleg: string,
  kunde: { id: number; name: string } | undefined,
): void {
  if (neueId === bisherigeId) return;
  if (!kunde || kunde.id !== neueId) throw new Error("Neuer Rechnungsempfänger nicht im Kundenstamm gefunden.");
  if (nameImBeleg !== kunde.name) {
    throw new Error("Empfängername muss zum gewählten Kundenstamm passen — keine Zuordnung auf einen anderen Namen.");
  }
}
