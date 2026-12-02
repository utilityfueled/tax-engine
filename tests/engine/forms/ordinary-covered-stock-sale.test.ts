/** Spec: spec/federal/ordinary-covered-stock-sale.yaml. */
import { expect, it } from "vitest";
import { calculateOrdinaryW2WithStockSale, digestCoveredStockSaleSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryCoveredStockSale } from "../../fixtures/ordinary-covered-stock-sale";

it("carries one reported stock sale through the preferential tax worksheet", () => {
  for (const year of [2025, 2026] as const) {
    const { sources, workpaper } = ordinaryCoveredStockSale(year);
    const packet = calculateOrdinaryW2WithStockSale(sources, { ...workpaper, canonicalInputSha256: digestCoveredStockSaleSources(sources) }, "2026-12-02");
    expect(packet.scheduleD).toEqual({ proceeds: "50000", costBasis: "10000", gain: "40000" });
    expect(packet.form1040.lines).toMatchObject({ "7a": "40000", "9": "75000", "25d": "3000",
      "15": year === 2025 ? "59250" : "58900", "16": year === 2025 ? "3710" : "3441", "37": year === 2025 ? "710" : "441" });
    expect(packet.form1040.lines["3b"]).toBeUndefined();
    expect(packet.form1040.scheduleDNotRequired).toBeUndefined();
    expect(packet.form1040.dividendWorksheet?.length).toBeGreaterThan(0);
  }
});

it("requires a covered long-term sale with no adjustments", () => {
  const { sources, workpaper } = ordinaryCoveredStockSale(2025);
  for (const change of [{ basisReportedToIRS: false }, { ordinaryBoxChecked: true }, { qofBoxChecked: true },
    { washSaleDisallowed: "1" }, { marketDiscount: "1" }, { adjustmentsRequired: true }, { federalWithheld: "10" },
    { acquired: "2024-06-15" }, { sold: "2025-02-29" }, { sold: "2026-05-10" }, { costBasis: "51000" },
    { holdingPeriod: "short" }, { recipientLastFour: "9999" }]) {
    const stockSale = { ...sources.stockSale, ...change };
    const changed = { ...sources, stockSale };
    expect(() => calculateOrdinaryW2WithStockSale(changed, { ...workpaper, originalStockSale: stockSale,
      canonicalInputSha256: digestCoveredStockSaleSources(changed) }, "2026-12-02")).toThrow();
  }
  const proof = { ...workpaper, canonicalInputSha256: digestCoveredStockSaleSources(sources) };
  expect(() => calculateOrdinaryW2WithStockSale(sources, { ...proof, originalStockSale: { ...sources.stockSale, proceeds: "50001" } }, "2026-12-02")).toThrow();
  expect(() => calculateOrdinaryW2WithStockSale(sources, proof, "2025-04-30")).toThrow();
  expect(() => calculateOrdinaryW2WithStockSale(sources, { ...proof, noCapitalLossCarryoverConfirmed: false }, "2026-12-02")).toThrow();
});

it("subtracts the reported Schedule D columns only after confirming an actual gain", () => {
  const base = ordinaryCoveredStockSale(2025, "2000");
  function calculate(proceeds: string, costBasis = "10000.42") {
    const stockSale = { ...base.sources.stockSale, proceeds, costBasis };
    const sources = { ...base.sources, stockSale };
    return calculateOrdinaryW2WithStockSale(sources, { ...base.workpaper, originalStockSale: stockSale,
      canonicalInputSha256: digestCoveredStockSaleSources(sources) }, "2026-12-02");
  }
  expect(calculate("10000.85").scheduleD).toEqual({ proceeds: "10001", costBasis: "10000", gain: "1" });
  expect(calculate("10000.49").form1040.lines["7a"]).toBe("0");
  expect(calculate("10001.49", "10000.50").scheduleD.gain).toBe("0");
  expect(() => calculate("10000.41")).toThrow(/loss/);
  expect(() => calculate("10000.42")).toThrow(/loss/);
});
