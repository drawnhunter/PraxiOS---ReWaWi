// Auflösung des IMAP-Kontos für providerseitige Gesendet-Ablagen.
import { getDb } from "../queries/connection";

export interface GesendetKonto {
  id: number;
  benutzer: string;
  smtpBenutzer: string | null;
  smtpAbsender: string | null;
  aktiv: boolean;
}

/** Extrahiert die Adresse auch aus „Name <user@example.de>“. */
export function emailAdresseNormalisieren(wert: string | null | undefined): string | null {
  const text = (wert ?? "").trim().toLocaleLowerCase("de-DE");
  if (!text) return null;
  const match = text.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  return match?.[0] ?? null;
}

/** Standardkonto zuerst, danach eindeutige Absender-/Benutzer-Zuordnung. */
export function waehleGesendetKontoId(
  konten: GesendetKonto[],
  optionen: {
    standardKontoId?: number | null;
    firmenEmail?: string | null;
    smtpUser?: string | null;
    smtpAbsender?: string | null;
  },
): number | null {
  const aktiv = konten.filter((k) => k.aktiv);
  if (optionen.standardKontoId != null && aktiv.some((k) => k.id === optionen.standardKontoId)) {
    return optionen.standardKontoId;
  }
  const gesucht = new Set([
    emailAdresseNormalisieren(optionen.firmenEmail),
    emailAdresseNormalisieren(optionen.smtpUser),
    emailAdresseNormalisieren(optionen.smtpAbsender),
  ].filter((x): x is string => Boolean(x)));
  if (gesucht.size === 0) return null;
  const treffer = aktiv.find((k) => [k.benutzer, k.smtpBenutzer, k.smtpAbsender]
    .some((wert) => {
      const adresse = emailAdresseNormalisieren(wert);
      return adresse !== null && gesucht.has(adresse);
    }));
  return treffer?.id ?? null;
}

/** DB-Auflösung für Versand ohne explizites kontoId (Firmen-SMTP). */
export async function gesendetKontoIdErmitteln(): Promise<number | null> {
  await import("@db/schema");
  const [settings, konten] = await Promise.all([
    getDb().query.companySettings.findFirst(),
    getDb().query.emailKonten.findMany(),
  ]);
  return waehleGesendetKontoId(konten, {
    standardKontoId: settings?.standardKontoId,
    firmenEmail: settings?.email,
    smtpUser: settings?.smtpUser,
    smtpAbsender: settings?.smtpAbsender,
  });
}
