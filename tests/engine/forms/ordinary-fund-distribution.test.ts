import {expect, it} from "vitest";
import {calculateOrdinaryW2WithQualifiedDividends, digestQualifiedDividendSources} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {ordinaryFundDistribution} from "../../fixtures/ordinary-fund-distribution";

const asOf = "2026-12-02";
const calculate = (bundle: ReturnType<typeof ordinaryFundDistribution>) =>
  calculateOrdinaryW2WithQualifiedDividends(bundle.sources, bundle.workpaper, asOf);

it("requires verified exception facts and matching original domestic fund amounts", () => {
  for (const year of [2025, 2026] as const) {
    const {sources, workpaper} = ordinaryFundDistribution(year);
    const proof = workpaper.capitalDistributionException;
    for (const patch of [
      {capitalDistributionException: undefined},
      {capitalDistributionException: {...proof, statementRecipientLastFour:"4444"}},
      ...Object.keys(proof).map(key => ({capitalDistributionException: {...proof, [key]: key === "capitalRecordsReference" ? "" : false}})),
      {originalDividend: {...workpaper.originalDividend, taxpayerSsn: "111224444"}},
      {originalDividend: {...workpaper.originalDividend, record: {...sources.dividend, totalCapitalGainDistributions: "2000.49"}}},
    ]) expect(() => calculateOrdinaryW2WithQualifiedDividends(sources, {...workpaper,...patch}, asOf)).toThrow();
    for (const key of ["section1250Gain","section1202Gain","collectiblesGain","foreignTaxPaid","section199ADividends"]) {
      expect(() => digestQualifiedDividendSources({...sources, dividend: {...sources.dividend, [key]: "0.01"}})).toThrow();
    }
    const obsolete = {...sources, dividend: {...sources.dividend, ordinaryDividends: "1000", totalCapitalGainDistributions: "0"}};
    expect(() => calculateOrdinaryW2WithQualifiedDividends(obsolete, {...workpaper,
      canonicalInputSha256: digestQualifiedDividendSources(obsolete), originalDividend: {...workpaper.originalDividend, record: obsolete.dividend}}, asOf)).toThrow();
  }
});

it("reports independent annual ordinary qualified and capital amounts exactly once", () => {
  for (const year of [2025, 2026] as const) {
    const pure = calculate(ordinaryFundDistribution(year));
    expect(pure).toMatchObject({scheduleDNotRequired: true, authority: {annualInstructions: year === 2025 ? "final" : "awaiting-final"},
      lines: {"3a": "0", "3b": "0", "7a": "2001", "9": "37001", "16": year === 2025 ? "2075" : "2023", "37": year === 2025 ? "75" : "23"}});
    const mixed = calculate(ordinaryFundDistribution(year, {ordinary:"1000.49", qualified:"600.50"}));
    expect(mixed.lines).toMatchObject({"3a":"601","3b":"1000","7a":"2001","9":"38001","11b":"38001"});
    expect(mixed.dividendWorksheet?.slice(1,4).map(row => row.value.toFixed())).toEqual(["601","2001","2602"]);
    const fractional = calculate(ordinaryFundDistribution(year, {gain:"0.49"}));
    expect(fractional).toMatchObject({scheduleDNotRequired:true, lines:{"7a":"0"}, dividendWorksheet:[]});
  }
});

it("taxes only the capital amount above the annual zero rate threshold at fifteen percent", () => {
  for (const year of [2025,2026] as const) {
    const actual = calculate(ordinaryFundDistribution(year, {gain:"35000.50"}));
    expect(actual.lines).toMatchObject({"7a":"35001","9":"70001","15":year === 2025 ? "54251" : "53901",
      "16":year === 2025 ? "2960" : "2691","37":year === 2025 ? "960" : "691"});
    expect(actual.dividendWorksheet?.find(row => row.line === "17")?.value.toFixed()).toBe(year === 2025 ? "5901" : "4451");
  }
});
