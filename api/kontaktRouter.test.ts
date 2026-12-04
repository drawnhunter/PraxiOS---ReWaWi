import { describe, expect, it } from "vitest";
import { kontaktUpdateInput } from "./kontaktRouter";

describe("Kontakt-Teilupdates", () => {
  it("setzt den Anlege-Typ nicht bei Reaktivieren oder anderen Teilupdates ein", () => {
    const update = kontaktUpdateInput.parse({ id: 42, archiviert: false });
    expect(update.typ).toBeUndefined();
    expect(update.archiviert).toBe(false);
  });

  it("akzeptiert eine ausdrückliche Rollenerweiterung auf beides", () => {
    expect(kontaktUpdateInput.parse({ id: 42, typ: "beides" }).typ).toBe("beides");
  });
});
