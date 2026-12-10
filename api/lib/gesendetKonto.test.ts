import { describe, expect, it } from "vitest";
import { emailAdresseNormalisieren, waehleGesendetKontoId, type GesendetKonto } from "./gesendetKonto";

const konten: GesendetKonto[] = [
  { id: 7, benutzer: "dr.vetter@imtz.de", smtpBenutzer: "dr.vetter@imtz.de", smtpAbsender: "Dr. Vetter <dr.vetter@imtz.de>", aktiv: true },
  { id: 8, benutzer: "info@imtz.de", smtpBenutzer: "info@imtz.de", smtpAbsender: null, aktiv: true },
  { id: 9, benutzer: "alt@imtz.de", smtpBenutzer: "alt@imtz.de", smtpAbsender: null, aktiv: false },
];

describe("Gesendet-Konto-Auflösung", () => {
  it("extrahiert Absenderadressen case-insensitiv", () => {
    expect(emailAdresseNormalisieren("Dr. Vetter <Dr.Vetter@IMTZ.de>")).toBe("dr.vetter@imtz.de");
    expect(emailAdresseNormalisieren(null)).toBeNull();
  });

  it("ordnet Firmen-SMTP dem passenden IMAP-Konto zu", () => {
    expect(waehleGesendetKontoId(konten, { smtpUser: "dr.vetter@imtz.de" })).toBe(7);
  });

  it("bevorzugt das konfigurierte Standardkonto", () => {
    expect(waehleGesendetKontoId(konten, { standardKontoId: 8, smtpUser: "dr.vetter@imtz.de" })).toBe(8);
  });

  it("verwendet keine inaktiven oder unbekannten Konten", () => {
    expect(waehleGesendetKontoId(konten, { smtpUser: "alt@imtz.de" })).toBeNull();
    expect(waehleGesendetKontoId(konten, { smtpUser: "unbekannt@example.de" })).toBeNull();
  });
});
