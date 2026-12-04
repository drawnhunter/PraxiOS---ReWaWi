import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderBerichtPdf } from "./berichtPdf";
import type { Bericht } from "./berichte";

const bericht: Bericht = {
  id: "pdf-test",
  titel: "Offene Posten — Debitoren",
  zeitraum: { von: "2026-01-01", bis: "2026-12-04" },
  spalten: [{ titel: "Rechnung" }, { titel: "Kunde" }, { titel: "Offen (€)", rechts: true }],
  zeilen: [{ zellen: ["2026-003", "PDF Testkunde", 4276.92] }],
  summenZeile: ["Summe", null, 4276.92],
};

describe("Berichts-PDF", () => {
  it("setzt die Projektschrift bereits im PDFKit-Konstruktor", () => {
    // Verhindert die Produktionsfalle: Ohne font sucht PDFKit bereits beim
    // Konstruktor nach dist/data/Helvetica.afm, noch vor dem ersten doc.font().
    const quelle = readFileSync(new URL("./berichtPdf.ts", import.meta.url), "utf8");
    expect(quelle).toMatch(/new PDFDocument\(\{[\s\S]*?font:\s*FONT_REGULAR\(\)/);
  });

  it("erzeugt ein echtes PDF mit deutschem Inhalt", async () => {
    const pdf = await renderBerichtPdf(bericht);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
