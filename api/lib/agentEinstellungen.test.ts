import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { autonomieFuerToken, idempotenzSchluessel, pseudonymisierungFuerToken } from "./agentEinstellungen";

describe("Token-spezifische Agent-Einstellungen (#268)", () => {
  it("vererbt Pseudonymisierung nur bei fehlendem Token-Wert", () => {
    expect(pseudonymisierungFuerToken(undefined, true)).toBe(true);
    expect(pseudonymisierungFuerToken({ pseudonymisierung: null }, false)).toBe(false);
    expect(pseudonymisierungFuerToken({ pseudonymisierung: false }, true)).toBe(false);
    expect(pseudonymisierungFuerToken({ pseudonymisierung: true }, false)).toBe(true);
  });

  it("erlaubt Vollautomatik additiv pro Token und behält den Instanz-Fallback", () => {
    expect(autonomieFuerToken({ vollautomatik: true }, "vorschlag")).toBe("vollautomatik");
    expect(autonomieFuerToken({ vollautomatik: false }, "vorschlag")).toBe("vorschlag");
    expect(autonomieFuerToken(undefined, "vollautomatik")).toBe("vollautomatik");
  });

  it("verwendet den Request-Token durchgängig und gated Finalisierung", () => {
    const quelle = readFileSync(new URL("../agentRouter.ts", import.meta.url), "utf8");
    expect(quelle).not.toContain("ladeSynonymKarte()");
    expect(quelle).toContain("ladeSynonymKarte(c.get(\"agentToken\"))");
    expect(quelle).toContain("Finalisierung erfordert Vollautomatik für dieses Token");
    expect(quelle).toContain("Umwandlung in eine Rechnung erfordert Vollautomatik für dieses Token");
  });

  it("trennt Idempotenz nach Token, Endpunkt, Body und Pseudonym-Modus", () => {
    const basis = { tokenId: 1, pfad: "/api/agent/rechnung-entwurf", body: "{}", pseudonym: true, key: "k1" };
    expect(idempotenzSchluessel(basis)).toBe(idempotenzSchluessel(basis));
    expect(idempotenzSchluessel({ ...basis, tokenId: 2 })).not.toBe(idempotenzSchluessel(basis));
    expect(idempotenzSchluessel({ ...basis, pfad: "/api/agent/mail/entwurf" })).not.toBe(idempotenzSchluessel(basis));
    expect(idempotenzSchluessel({ ...basis, body: '{"x":1}' })).not.toBe(idempotenzSchluessel(basis));
    expect(idempotenzSchluessel({ ...basis, pseudonym: false })).not.toBe(idempotenzSchluessel(basis));
  });
});
