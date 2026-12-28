import { describe, expect, it } from "vitest";
import { pruefeEmpfaengerwechsel } from "./empfaenger";

describe("Empfängerwechsel (#268)", () => {
  it("akzeptiert neue ID nur mit exakt passendem Stamm-Namen", () => {
    expect(() => pruefeEmpfaengerwechsel(1, 2, "Kühnel", { id: 2, name: "Kühnel" })).not.toThrow();
  });

  it("verhindert Verwechslung mit altem oder abweichendem Datensatz", () => {
    expect(() => pruefeEmpfaengerwechsel(1, 2, "Kühnel", { id: 2, name: "Vetter" })).toThrow("Kundenstamm");
    expect(() => pruefeEmpfaengerwechsel(1, 2, "Kühnel", undefined)).toThrow("nicht");
  });

  it("lässt unveränderte Beziehung unangetastet", () => {
    expect(() => pruefeEmpfaengerwechsel(1, 1, "Historischer Snapshot", undefined)).not.toThrow();
  });
});
