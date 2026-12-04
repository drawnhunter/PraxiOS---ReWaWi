// Gemeinsame, datenbankunabhängige Normalisierung für die Mail-Suche.
export function normalisiereMailSuchtext(wert: string): string {
  return wert.trim().toLocaleLowerCase("de-DE");
}

/** Freitext in beliebigen Mailfeldern; null entspricht einem leeren Feld. */
export function mailFreitextEnthalten(felder: (string | null | undefined)[], wert: string): boolean {
  const nadel = normalisiereMailSuchtext(wert);
  if (!nadel) return true;
  return felder.some((feld) => normalisiereMailSuchtext(feld ?? "").includes(nadel));
}
