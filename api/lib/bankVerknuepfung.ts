export interface BankLinkZeile {
  zugeordneterBetrag?: string | number | null;
  betrag?: string | number | null;
}

export interface VerknuepfungPlan {
  linkBetrag: number;
  bankAlt: number;
  bankNeu: number;
  manuellAlt: number;
  manuellNeu: number;
}

const rund = (n: number) => Math.round(n * 100) / 100;

/** Reine Fachprüfung und Bank-/Manuell-Verschiebung für #266. */
export function planeVerknuepfungOhneZahlung(e: {
  bankStatus: string;
  betrag: number;
  invoiceId?: number | null;
  incomingInvoiceId?: number | null;
  typ: "ausgang" | "eingang";
  ziel: { brutto: number; bezahltBetrag: number; status?: string; bezahltAm?: string | null };
  bestehendeLinks: BankLinkZeile[];
}): VerknuepfungPlan {
  if (e.bankStatus !== "offen" || e.invoiceId || e.incomingInvoiceId) {
    throw new Error("Bankbuchung ist nicht offen oder bereits verknüpft.");
  }
  const linkBetrag = Math.abs(e.betrag);
  if (!(linkBetrag > 0)) throw new Error("Bankbetrag muss von 0 verschieden sein.");
  if (e.typ === "ausgang" && e.betrag <= 0) throw new Error("Geldeingang passt nicht zur Ausgangsrechnung.");
  if (e.typ === "eingang" && e.betrag >= 0) throw new Error("Geldausgang passt nicht zum Eingangsbeleg.");
  if (e.typ === "ausgang" && e.ziel.status && e.ziel.status !== "finalisiert") {
    throw new Error("Ausgangsrechnung muss finalisiert sein.");
  }
  if (e.typ === "eingang" && e.ziel.bezahltAm == null) {
    throw new Error("Eingangsbeleg ist nicht als vollständig bezahlt markiert.");
  }
  if (e.ziel.bezahltBetrag + 0.004 < e.ziel.brutto) {
    throw new Error("Ziel ist noch nicht vollständig bezahlt — normale Zahlungsroute verwenden.");
  }
  const bankAlt = e.bestehendeLinks.reduce((sum, link) =>
    sum + Number(link.zugeordneterBetrag ?? Math.abs(Number(link.betrag ?? 0))), 0);
  const bezahlt = e.ziel.bezahltBetrag;
  const bankNeu = bankAlt + linkBetrag;
  const manuellAlt = bezahlt - bankAlt;
  const manuellNeu = bezahlt - bankNeu;
  if (bankNeu > bezahlt + 0.004 || manuellNeu < -0.004) {
    throw new Error("Linkbetrag überschreitet den bereits bezahlten Gesamtbetrag.");
  }
  return {
    linkBetrag: rund(linkBetrag),
    bankAlt: rund(bankAlt),
    bankNeu: rund(bankNeu),
    manuellAlt: rund(Math.max(0, manuellAlt)),
    manuellNeu: rund(Math.max(0, manuellNeu)),
  };
}

export function istGleicheBankverknuepfung(
  t: { status: string; betrag: number; invoiceId: number | null; incomingInvoiceId: number | null; zugeordneterBetrag?: number | null; zahlungsneutral?: boolean | null },
  typ: "ausgang" | "eingang",
  zielId: number,
): boolean {
  return t.status === "zugeordnet" &&
    (typ === "ausgang" ? t.invoiceId === zielId : t.incomingInvoiceId === zielId) &&
    t.zahlungsneutral === true &&
    Math.abs(Number(t.zugeordneterBetrag ?? NaN) - Math.abs(t.betrag)) <= 0.004;
}
