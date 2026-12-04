import { describe, expect, it } from "vitest";
import {
  dedupeKontakt,
  normalisiereEmail,
  strasseKombinieren,
  teileStrasse,
  typAusRollen,
  type KontaktStamm,
} from "./kontaktstamm";
import { kontaktWerteAusAltbestand, migrationsTreffer } from "./kontaktstammMigration";

function kontakt(patch: Partial<KontaktStamm>): KontaktStamm {
  return {
    id: 1, typ: "kontakt", kundenId: null, lieferantId: null,
    name: "Muster", vorname: null, zusatz: null, email: null, telefon: null, firma: null,
    strasse: null, hausnummer: null, plz: null, ort: null, land: "Deutschland",
    ustIdNr: null, zahlungszielTage: null, kategorieId: null, debitornummer: null,
    kreditornummer: null, synonym: null, notiz: null, bemerkung: null, archiviert: false,
    quelle: "manuell", erstelltVon: "mensch", createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-01"),
    ...patch,
  };
}

describe("Kontaktstamm Hilfsfunktionen", () => {
  it("trennt Straße und Hausnummer aus bisherigen kombinierten Angaben", () => {
    expect(teileStrasse("Hauptstraße 12a")).toEqual({ strasse: "Hauptstraße", hausnummer: "12a" });
    expect(teileStrasse("Musterweg 4 - 6")).toEqual({ strasse: "Musterweg", hausnummer: "4-6" });
    expect(teileStrasse("Straße ohne Nummer")).toEqual({ strasse: "Straße ohne Nummer", hausnummer: null });
  });

  it("kombiniert die getrennten Felder für bisherige Beleg-Snapshots", () => {
    expect(strasseKombinieren("Hauptstraße", "12a")).toBe("Hauptstraße 12a");
    expect(strasseKombinieren("Hauptstraße", null)).toBe("Hauptstraße");
  });

  it("normalisiert E-Mails und leere Werte", () => {
    expect(normalisiereEmail("  Max@Example.DE ")).toBe("max@example.de");
    expect(normalisiereEmail(" ")).toBeNull();
  });

  it("leitet den Typ ausschließlich aus den erhaltenen Rollen-IDs ab", () => {
    expect(typAusRollen(null, null)).toBe("kontakt");
    expect(typAusRollen(10, null)).toBe("kunde");
    expect(typAusRollen(null, 20)).toBe("lieferant");
    expect(typAusRollen(10, 20)).toBe("beides");
  });
});

describe("Kontaktstamm-Dedupe und Altbestand", () => {
  it("gibt einer E-Mail Vorrang vor einem abweichenden Name+PLZ-Treffer", () => {
    const perName = kontakt({ id: 1, name: "Ziel", plz: "12345" });
    const perMail = kontakt({ id: 2, name: "Alter Mailname", email: "Ziel@Example.de", plz: "99999" });
    const treffer = dedupeKontakt([perName, perMail], { name: "Ziel", plz: "12345", email: "ziel@example.de" }, "kunde");
    expect(treffer?.id).toBe(2);
  });

  it("belegt eine bereits vergebene Kunden-ID nicht doppelt", () => {
    const belegt = kontakt({ id: 1, kundenId: 100, typ: "kunde", name: "Dublette", plz: "12345" });
    expect(dedupeKontakt([belegt], { name: "Dublette", plz: "12345" }, "kunde")).toBeUndefined();
    expect(dedupeKontakt([belegt], { name: "Dublette", plz: "12345" }, "lieferant")?.id).toBe(1);
  });

  it("verwendet dieselbe rollenfreie Auswahl in der Datenmigration", () => {
    const frei = kontakt({ id: 7, email: "gleich@example.de" });
    expect(migrationsTreffer([frei], { name: "Anders", email: "gleich@example.de" }, "kunde")?.id).toBe(7);
  });

  it("erhält historische IDs und Finanzdaten bei der Altübernahme", () => {
    const kunde = kontaktWerteAusAltbestand({
      id: 100, name: "Kunde GmbH", strasse: "Hauptstraße 12a", plz: "12345", ort: "Potsdam",
      email: "KUNDE@EXAMPLE.DE", debitornummer: 10123, zahlungszielTage: 30, notizen: "Bestand",
    }, "kunde");
    expect(kunde.kundenId).toBe(100);
    expect(kunde.lieferantId).toBeNull();
    expect(kunde.typ).toBe("kunde");
    expect(kunde.strasse).toBe("Hauptstraße");
    expect(kunde.hausnummer).toBe("12a");
    expect(kunde.email).toBe("kunde@example.de");
    expect(kunde.debitornummer).toBe(10123);
    expect(kunde.bemerkung).toBe("Bestand");

    const lieferant = kontaktWerteAusAltbestand({ id: 55, name: "Lieferant", kategorieId: 9 }, "lieferant");
    expect(lieferant.lieferantId).toBe(55);
    expect(lieferant.kundenId).toBeNull();
    expect(lieferant.kategorieId).toBe(9);
  });

  it("liest rohe MySQL-Snake-Case-Felder ohne Verlust von Finanzdaten und Datum", () => {
    const alt = kontaktWerteAusAltbestand({
      id: 77, name: "Rohdaten GmbH", ust_id_nr: "DE998877", zahlungsziel_tage: 21,
      kategorie_id: "4", created_at: "2024-06-01T10:00:00.000Z",
    }, "kunde");
    expect(alt.ustIdNr).toBe("DE998877");
    expect(alt.zahlungszielTage).toBe(21);
    expect(alt.kategorieId).toBe(4);
    expect(alt.createdAt?.toISOString()).toBe("2024-06-01T10:00:00.000Z");
  });
});
