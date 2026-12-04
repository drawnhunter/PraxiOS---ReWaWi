import { describe, expect, it } from "vitest";
import { ladeWeiterleitungsAnhaenge } from "./mailWeiterleitung";

const metadaten = [{ name: "Befund.pdf" }, { name: "Labor.pdf" }];

describe("Weiterleitungs-Anhänge", () => {
  it("übernimmt alle Anhänge mit Inhalt und Reihenfolge", async () => {
    const aufgerufen: number[] = [];
    const ergebnis = await ladeWeiterleitungsAnhaenge(metadaten, async (index) => {
      aufgerufen.push(index);
      return { dateiname: metadaten[index].name, base64: index === 0 ? "YmVmdW5k" : "bGFib3I=", mime: "application/pdf" };
    });
    expect(aufgerufen).toEqual([0, 1]);
    expect(ergebnis).toEqual([
      { dateiname: "Befund.pdf", base64: "YmVmdW5k", mime: "application/pdf" },
      { dateiname: "Labor.pdf", base64: "bGFib3I=", mime: "application/pdf" },
    ]);
  });

  it("bricht sichtbar ab, statt eine Mail ohne fehlenden Anhang zu öffnen", async () => {
    await expect(ladeWeiterleitungsAnhaenge(metadaten, async (index) => {
      if (index === 1) throw new Error("IMAP nicht erreichbar");
      return { dateiname: "Befund.pdf", base64: "YmVmdW5k", mime: "application/pdf" };
    })).rejects.toThrow("Labor.pdf konnte nicht übernommen werden: IMAP nicht erreichbar");
  });

  it("akzeptiert auch Mails ohne Anhänge", async () => {
    await expect(ladeWeiterleitungsAnhaenge([], async () => {
      throw new Error("darf nicht aufgerufen werden");
    })).resolves.toEqual([]);
  });
});
