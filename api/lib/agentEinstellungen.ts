import { createHash } from "node:crypto";

export type TokenPseudonym = { pseudonymisierung?: boolean | null };
export type TokenAutonomie = { vollautomatik?: boolean | null };

/** Idempotenz nur innerhalb desselben Tokens, Endpunkts, Bodys und Datenschutzmodus. */
export function idempotenzSchluessel(e: {
  tokenId: number;
  pfad: string;
  body: string;
  pseudonym: boolean;
  key: string;
}): string {
  return createHash("sha256").update(JSON.stringify({
    tokenId: e.tokenId, pfad: e.pfad, body: e.body, pseudonym: e.pseudonym, key: e.key,
  })).digest("hex");
}

/** null/undefined erben die Instanz; true/false gelten nur für dieses Token. */
export function pseudonymisierungFuerToken(token: TokenPseudonym | undefined, instanz: boolean): boolean {
  return token?.pseudonymisierung ?? instanz;
}

/** Token-Freigabe als additive Ausnahme; globale Vollautomatik bleibt kompatibel. */
export function autonomieFuerToken(
  token: TokenAutonomie | undefined,
  instanz: "vorschlag" | "vollautomatik",
): "vorschlag" | "vollautomatik" {
  return token?.vollautomatik === true || instanz === "vollautomatik" ? "vollautomatik" : "vorschlag";
}
