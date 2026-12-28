import { describe, expect, it } from "vitest";
import { agentLieferant, agentName, maskiereGegenstelle, maskiereLogText, type SynonymKarte } from "./pseudonym";

const karte: SynonymKarte = {
  aktiv: true,
  kunden: new Map(),
  lieferanten: new Map(),
  namen: [{ id: 2, name: "Kühnel", synonym: "K-0002", art: "kunde" }],
};

describe("Log-Maskierung (#268)", () => {
  it("maskiert bekannte Namen und E-Mail-Adressen auch in JSON-Details", () => {
    expect(maskiereLogText(karte, '{"kunde":"Kühnel","empfaenger":"info@imtz.de"}'))
      .toBe('{"kunde":"K-0002","empfaenger":"…@imtz.de"}');
  });

  it("lässt Klartext bei deaktivierter Pseudonymisierung unverändert", () => {
    const text = "Kühnel · info@imtz.de";
    expect(maskiereLogText({ ...karte, aktiv: false }, text)).toBe(text);
  });

  it("fällt bei neuen IDs und kurzen Namen niemals auf Klartext zurück", () => {
    expect(agentName(karte, 999, "Neuer Kunde")).toBe("K-0999");
    expect(maskiereGegenstelle(karte, "Max")).not.toBe("Max");
    expect(agentLieferant({ ...karte, namen: [{ id: 8, name: "Vetter", synonym: "", art: "lieferant" }] }, "Vetter")).toBe("L-0008");
  });
});
