export interface WeiterleitungsAnhang {
  dateiname: string;
  base64: string;
  mime: string;
}

/**
 * Lädt Anhänge in ihrer ursprünglichen Reihenfolge vollständig. Ein fehlender
 * Anhang bricht ab, damit niemals still eine unvollständige Weiterleitung
 * geöffnet oder versendet wird.
 */
export async function ladeWeiterleitungsAnhaenge(
  metadaten: { name?: string | null }[],
  lade: (index: number) => Promise<WeiterleitungsAnhang>,
): Promise<WeiterleitungsAnhang[]> {
  const anhaenge: WeiterleitungsAnhang[] = [];
  for (let index = 0; index < metadaten.length; index++) {
    try {
      const a = await lade(index);
      if (!a.base64 || !a.dateiname) throw new Error("Inhalt oder Dateiname fehlt");
      anhaenge.push(a);
    } catch (e) {
      const name = metadaten[index]?.name || `Anhang ${index + 1}`;
      throw new Error(`${name} konnte nicht übernommen werden: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return anhaenge;
}
