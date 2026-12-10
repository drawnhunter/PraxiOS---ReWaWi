import { describe, expect, it, vi } from "vitest";
import { archiviereGesendeteMail } from "./mailVersand";

const mailDaten = { from: "Dr. Vetter <dr.vetter@imtz.de>", to: "patient@example.de", subject: "Befund", text: "Zugaenge" };
const anhaenge = [{ dateiname: "befund.pdf", base64: "YmVmdW5k", mime: "application/pdf" }];

describe("archiviereGesendeteMail", () => {
  it("appendet auch Firmen-SMTP über das aufgelöste Konto", async () => {
    const append = vi.fn().mockResolvedValue(undefined);
    const lokalSichern = vi.fn();
    const ergebnis = await archiviereGesendeteMail(
      { mailDaten, messageId: "<m1>", anhaenge },
      { kontoIdAufloesen: async () => 7, append, lokalSichern },
    );
    expect(ergebnis).toEqual({ kontoId: 7 });
    expect(append).toHaveBeenCalledWith(7, mailDaten, "<m1>", anhaenge);
    expect(lokalSichern).not.toHaveBeenCalled();
  });

  it("meldet fehlende Kontozuordnung als Warnung, nicht als SMTP-Fehlschlag", async () => {
    const append = vi.fn();
    const ergebnis = await archiviereGesendeteMail(
      { mailDaten, anhaenge },
      { kontoIdAufloesen: async () => null, append },
    );
    expect(ergebnis.kontoId).toBeNull();
    expect(ergebnis.warnung).toContain("kein IMAP-Konto");
    expect(append).not.toHaveBeenCalled();
  });

  it("sichert bei Append-Fehler lokal und behält die Warnung", async () => {
    const append = vi.fn().mockRejectedValue(new Error("IMAP nicht erreichbar"));
    const lokalSichern = vi.fn().mockResolvedValue(undefined);
    const ergebnis = await archiviereGesendeteMail(
      { mailDaten, messageId: "<m2>", anhaenge },
      { kontoIdAufloesen: async () => 7, append, lokalSichern },
    );
    expect(lokalSichern).toHaveBeenCalledWith(7, mailDaten, "<m2>", anhaenge, "IMAP nicht erreichbar");
    expect(ergebnis.warnung).toContain("lokale Rückfallsicherung");
  });
});
