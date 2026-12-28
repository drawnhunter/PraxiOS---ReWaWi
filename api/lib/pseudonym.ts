// ── DSGVO-Pseudonymisierung der Agent-API ──────────────────────────────────
// Kunden/Lieferanten erscheinen als Synonym (K-0001/L-0001), Bank-Gegenstellen
// werden gegen bekannte Stammdaten aufgelöst oder maskiert. Die Klarnamen
// bleiben im System (GoBD); die Agent-API liefert standardmäßig Pseudonyme.
import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb } from "../queries/connection";
import { kontakte, companySettings } from "@db/schema";
import { besterTreffer } from "@contracts/fuzzy";
import { pseudonymisierungFuerToken, type TokenPseudonym } from "./agentEinstellungen";

export async function pseudonymAktiv(): Promise<boolean> {
  const s = await getDb().query.companySettings.findFirst({
    where: eq(companySettings.id, 1),
    columns: { agentPseudonym: true },
  });
  return s?.agentPseudonym !== false; // Standard: an
}

/** Synonym nach Anlage eines Stammdatensatzes vergeben (K-/L- + historische ID). */
export async function vergibSynonym(tabelle: "customers" | "suppliers", id: number): Promise<string> {
  const db = getDb();
  const art = tabelle === "customers" ? "kunde" : "lieferant";
  const kontakt = await db.query.kontakte.findFirst({
    where: eq(tabelle === "customers" ? kontakte.kundenId : kontakte.lieferantId, id),
  });
  if (!kontakt) throw new Error(`${art === "kunde" ? "Kunde" : "Lieferant"} nicht gefunden.`);
  const synonym = kontakt.synonym ?? `${art === "kunde" ? "K" : "L"}-${String(id).padStart(4, "0")}`;
  if (!kontakt.synonym) {
    await db.update(kontakte).set({ synonym }).where(eq(kontakte.id, kontakt.id));
    pseudonymCacheLeeren();
  }
  return synonym;
}

export interface SynonymKarte {
  aktiv: boolean;
  kunden: Map<number, string>;
  lieferanten: Map<number, string>;
  namen: { id: number; name: string; synonym: string; art: "kunde" | "lieferant" }[];
}

let cache: { karte: SynonymKarte; zeit: number } | null = null;
const CACHE_MS = 30_000;

export async function ladeSynonymKarte(token?: TokenPseudonym): Promise<SynonymKarte> {
  // Kontakte/Synonyme bleiben gemeinsam gecacht; aktiv wird pro Token ergänzt.
  const aktiv = pseudonymisierungFuerToken(token, await pseudonymAktiv());
  if (cache && Date.now() - cache.zeit < CACHE_MS) return { ...cache.karte, aktiv };
  const rows = await getDb().select().from(kontakte);
  const k = rows.filter((x) => x.kundenId != null)
    .map((x) => ({ id: x.kundenId!, name: x.name, synonym: x.synonym }));
  const l = rows.filter((x) => x.lieferantId != null)
    .map((x) => ({ id: x.lieferantId!, name: x.name, synonym: x.synonym }));
  const karte: SynonymKarte = {
    aktiv,
    kunden: new Map(k.map((x) => [x.id, x.synonym ?? `K-${String(x.id).padStart(4, "0")}`])),
    lieferanten: new Map(l.map((x) => [x.id, x.synonym ?? `L-${String(x.id).padStart(4, "0")}`])),
    namen: [
      ...k.map((x) => ({ id: x.id, name: x.name, synonym: x.synonym ?? "", art: "kunde" as const })),
      ...l.map((x) => ({ id: x.id, name: x.name, synonym: x.synonym ?? "", art: "lieferant" as const })),
    ],
  };
  cache = { karte, zeit: Date.now() };
  return karte;
}

export function pseudonymCacheLeeren() {
  cache = null;
}

/** Anzeigename für die Agent-API: Synonym wenn aktiv, sonst Klarname. */
export function agentName(karte: SynonymKarte, kundenId: number | null, klarname: string): string {
  if (!karte.aktiv || kundenId === null) return klarname;
  return karte.kunden.get(kundenId) ?? `K-${String(kundenId).padStart(4, "0")}`;
}

/** Bank-Gegenstelle: bekannte Stammdaten → Synonym; unbekannt → maskiert. */
export function maskiereGegenstelle(karte: SynonymKarte, name: string): string {
  if (!karte.aktiv) return name;
  const t = besterTreffer(karte.namen, name, (x) => x.name, 80);
  if (t) return t.treffer.synonym || (t.treffer.art === "kunde" ? `K-${String(t.treffer.id).padStart(4, "0")}` : `L-${String(t.treffer.id).padStart(4, "0")}`);
  const sauber = name.trim().replace(/\s+/g, " ");
  const hash = createHash("sha256").update(sauber.toLowerCase()).digest("hex").slice(0, 4);
  // Auch kurze unbekannte Namen werden nie klar zurückgegeben.
  return sauber.length <= 8 ? `…${hash}` : `${sauber.slice(0, 8)}…${hash}`;
}

/** Maskiert bekannte Klarnamen und E-Mail-Adressen auch in Log-/Audit-Texten. */
export function maskiereLogText(karte: SynonymKarte, text: string): string {
  if (!karte.aktiv || !text) return text;
  let aus = text;
  for (const n of karte.namen) {
    if (!n.name) continue;
    const synonym = n.synonym || `${n.art === "kunde" ? "K" : "L"}-${String(n.id).padStart(4, "0")}`;
    aus = aus.replaceAll(n.name, synonym);
  }
  return aus.replace(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, (adresse) => `…@${adresse.split("@")[1]}`);
}

/** Lieferantenname → Synonym (Eingangsbelege). */
export function agentLieferant(karte: SynonymKarte, klarname: string): string {
  if (!karte.aktiv) return klarname;
  const t = besterTreffer(karte.namen.filter((x) => x.art === "lieferant"), klarname, (x) => x.name, 80);
  return t ? t.treffer.synonym || `L-${String(t.treffer.id).padStart(4, "0")}` : maskiereGegenstelle(karte, klarname);
}
