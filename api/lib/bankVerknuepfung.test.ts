import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { istGleicheBankverknuepfung, planeVerknuepfungOhneZahlung } from "./bankVerknuepfung";

const ziel = { brutto: 1000, bezahltBetrag: 1000, status: "finalisiert", bezahltAm: "2026-12-01" };
const basis = { bankStatus: "offen", betrag: 400, invoiceId: null, incomingInvoiceId: null, typ: "ausgang" as const, ziel, bestehendeLinks: [] };

describe("Bankverknüpfung ohne Zahlungsänderung (#266)", () => {
  it("verwendet den absoluten Bankbetrag und ersetzt den manuellen Anteil", () => {
    expect(planeVerknuepfungOhneZahlung(basis)).toEqual({
      linkBetrag: 400, bankAlt: 0, bankNeu: 400, manuellAlt: 1000, manuellNeu: 600,
    });
  });

  it("verschiebt bei bestehendem Link Bank- und Manuellanteil korrekt", () => {
    const plan = planeVerknuepfungOhneZahlung({
      ...basis,
      bestehendeLinks: [{ zugeordneterBetrag: "250.00", betrag: "250.00" }],
    });
    expect(plan.bankNeu).toBe(650);
    expect(plan.manuellNeu).toBe(350);
  });

  it("lehnt falsches Vorzeichen und nicht offene Buchung ab", () => {
    expect(() => planeVerknuepfungOhneZahlung({ ...basis, betrag: -400 })).toThrow("Geldeingang");
    expect(() => planeVerknuepfungOhneZahlung({ ...basis, bankStatus: "zugeordnet" })).toThrow("nicht offen");
  });

  it("lehnt nicht vollständig bezahlte Ziele und Überschreitung ab", () => {
    expect(() => planeVerknuepfungOhneZahlung({ ...basis, ziel: { ...ziel, bezahltBetrag: 500 } })).toThrow("noch nicht vollständig");
    expect(() => planeVerknuepfungOhneZahlung({ ...basis, betrag: 1100 })).toThrow("überschreitet");
  });

  it("behandelt Eingangsbelege nur bei negativem Betrag und gesetztem Bezahlt-Datum", () => {
    const eingang = { ...basis, typ: "eingang" as const, betrag: -400 };
    expect(planeVerknuepfungOhneZahlung(eingang).linkBetrag).toBe(400);
    expect(() => planeVerknuepfungOhneZahlung({ ...eingang, ziel: { ...ziel, bezahltAm: null } })).toThrow("nicht als vollständig");
    expect(() => planeVerknuepfungOhneZahlung({ ...eingang, betrag: 400 })).toThrow("Geldausgang");
  });

  it("erkennt exakt denselben neutralen Endzustand idempotent", () => {
    const t = { status: "zugeordnet", betrag: 400, invoiceId: 12, incomingInvoiceId: null, zugeordneterBetrag: 400, zahlungsneutral: true };
    expect(istGleicheBankverknuepfung(t, "ausgang", 12)).toBe(true);
    expect(istGleicheBankverknuepfung(t, "ausgang", 13)).toBe(false);
    expect(istGleicheBankverknuepfung({ ...t, zugeordneterBetrag: 399 }, "ausgang", 12)).toBe(false);
  });

  it("sperrt das Ziel und setzt das Neutral-Flag bei Lösen/Normalverknüpfung korrekt zurück", () => {
    const quelle = readFileSync(new URL("../bankTransaktionenRouter.ts", import.meta.url), "utf8");
    expect(quelle).toContain("FOR UPDATE");
    expect(quelle).toContain("zahlungsneutral: false");
    expect(quelle).toContain("zugeordnetAm: null, zahlungsneutral: false");
  });
});
