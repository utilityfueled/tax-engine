/** Spec: spec/federal/ordinary-w2-traditional-ira.yaml */
import { expect, it } from "vitest";
import { reconcileRetirementOriginalBoxes } from "@/lib/ordinary-pension-copy-b";

it("requires the annual payer copy to agree with the zero-basis and excluded boxes", () => {
  for (const year of [2025,2026] as const) {
    const box5 = year === 2025 ? 564 : 588;
    const rowAt = (bottom: number) => Math.abs(bottom - box5) < 1;
    expect(() => reconcileRetirementOriginalBoxes(year, () => "", () => false)).not.toThrow();
    expect(() => reconcileRetirementOriginalBoxes(year, ([,y]) => rowAt(y) ? "0.00" : "", () => false)).not.toThrow();
    expect(() => reconcileRetirementOriginalBoxes(year, ([,y]) => rowAt(y) ? "2000.00" : "", () => false)).toThrow();
    expect(() => reconcileRetirementOriginalBoxes(year, () => "", ([,y]) => rowAt(y))).toThrow();
  }
});

it("holds additional printed gains, returned earnings, state reporting and Roth years", () => {
  const conflicting = [
    [2025,302.4,612,"1500.00"],[2025,403.2,564,"15.00"],[2025,166.6,468,"2018"],
    [2025,397,480,"PA-888"],[2026,449.2,552,"300.01"],[2026,305.2,444,"50.00"],
  ] as const;
  for (const [year,x,y,value] of conflicting) {
    expect(() => reconcileRetirementOriginalBoxes(year, ([l,b]) => l === x && b === y ? value : "", () => false)).toThrow();
  }
});
