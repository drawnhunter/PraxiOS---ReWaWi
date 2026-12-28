import { describe, expect, it } from "vitest";
import { faelligkeitFuerEntwurf } from "./faelligkeit";

describe("Exakte Fälligkeit beim Entwurf", () => {
  it("behält ohne manuelle Auswahl die bisherige Tage-Regel", () => {
    expect(faelligkeitFuerEntwurf("2026-12-28", 14)).toBe("2027-01-11");
    expect(faelligkeitFuerEntwurf("2026-12-28", 0)).toBe("2026-12-28");
  });

  it("verwendet ein exakt gewähltes Datum mit Vorrang", () => {
    expect(faelligkeitFuerEntwurf("2026-12-28", 14, "2027-01-31")).toBe("2027-01-31");
  });

  it("lehnt ungültige Datumsangaben ab", () => {
    expect(() => faelligkeitFuerEntwurf("2026-12-28", 14, "31.01.2027")).toThrow("JJJJ-MM-TT");
    expect(() => faelligkeitFuerEntwurf("2026-12-28", 14, "2027-99-99")).toThrow();
    expect(() => faelligkeitFuerEntwurf("2026-12-28", 14, "2027-02-31")).toThrow();
  });
});
