import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mailFreitextEnthalten, normalisiereMailSuchtext } from "./mailSuche";

describe("Mail-Suche", () => {
  it("findet Roland Essler mit Essler und essler, auch ohne Treffer in Betreff/Text", () => {
    const mail = ["Roland Essler", "roland.essler@gmx.net", "Christian", "Hallo\nWaren gestern in der Uni"];
    expect(mailFreitextEnthalten(mail, "Essler")).toBe(true);
    expect(mailFreitextEnthalten(mail, "essler")).toBe(true);
    expect(mailFreitextEnthalten([mail[2], mail[3]], "essler")).toBe(false);
  });

  it("normalisiert Groß-/Kleinschreibung und Leerzeichen", () => {
    expect(normalisiereMailSuchtext("  ESSLER ")).toBe("essler");
    expect(mailFreitextEnthalten(["Ärztin Übelacker"], "ärztin übelacker")).toBe(true);
  });

  it("lässt die sichtbar gewählte Datumssortierung unangetastet", () => {
    // Regression: Die alte CASE-Relevanz sortierte alte Betreff-Treffer vor
    // neue Absender-Treffer und erzeugte dadurch >40 scheinbar fehlende Mails.
    const quelle = readFileSync(new URL("../mailPostfachRouter.ts", import.meta.url), "utf8");
    expect(quelle).not.toContain("desc(relevanz)");
    expect(quelle).not.toContain("let relevanz");
    expect(quelle).toContain("mailTextLike(absenderName, wort)");
    expect(quelle).toContain(": [desc(mailMails.datum), desc(mailMails.id)]");
  });
});
