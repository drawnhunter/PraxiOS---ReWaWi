import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

function tsDateien(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) return tsDateien(pfad);
    return pfad.endsWith(".ts") && !pfad.endsWith(".test.ts") ? [pfad] : [];
  });
}

describe("Kontaktstamm-Architekturwache", () => {
  it("verhindert operative ORM-Zugriffe auf die alten Kunden-/Lieferantentabellen", () => {
    // Migration und ID-Historie dürfen die Alttabellen weiterhin roh lesen.
    const erlaubt = new Set(["api/migrate.ts", "api/lib/kontaktstammMigration.ts"]);
    const verboten = /(?:\.query\.(?:customers|suppliers)\b|\.(?:from|insert|update|delete)\((?:customers|suppliers)\))/;
    const verstoesse = tsDateien(join(process.cwd(), "api"))
      .filter((pfad) => !erlaubt.has(relative(process.cwd(), pfad).replaceAll("\\", "/")))
      .filter((pfad) => verboten.test(readFileSync(pfad, "utf8")))
      .map((pfad) => relative(process.cwd(), pfad));
    expect(verstoesse).toEqual([]);
  });
});
