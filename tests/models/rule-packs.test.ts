// Spec: spec/federal/rule-packs.yaml
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { getConstants, getRulePack, TAX_CONSTANTS } from "@/models/constants.js";
import { calculateFederalTax } from "@/engine/federal.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

describe("explicit federal rule packs", () => {
  it("rejects incomplete 2026 and unknown years before calculating", () => {
    for (const year of [2026, 2027, 0, NaN]) {
      expect(() => getConstants(year)).toThrow();
      expect(() => calculateFederalTax({ ...simpleW2Fixture,
        taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year } })).toThrow();
    }
    expect(getRulePack(2026).calculationStatus).toBe("incomplete");
    expect(() => getRulePack(2027)).toThrow(/Unknown tax year/);
    expect(TAX_CONSTANTS[2026]).toBeUndefined();
  });

  it("protects historical constants against nested mutations", () => {
    const constants = getConstants(2025);
    expect(() => { constants.standardDeduction.single = new Decimal("1"); }).toThrow();
    expect(() => { constants.taxBrackets.single[0].rate = new Decimal("1"); }).toThrow();
    expect(() => { constants.standardDeduction.single.d![0] = 1; }).toThrow();
    expect(constants.standardDeduction.single.toString()).toBe("15750");
    expect(constants.standardDeduction.single.plus("0.25").toString()).toBe("15750.25");
    expect(calculateFederalTax(simpleW2Fixture).taxYear).toBe(2025);
  });

  it("records sources and unfinished review without claiming filing readiness", () => {
    for (const year of [2025, 2026]) {
      const pack = getRulePack(year);
      expect(pack.taxYear).toBe(year);
      expect(pack.ruleVersion).toMatch(new RegExp(`^${year}\\.`));
      expect(pack.reviewStatus).toBe("independent-review-pending");
      expect(pack.filingQualified).toBe(false);
      expect(pack.sources.length).toBeGreaterThan(0);
      expect(pack.sources.every(source => /^\d{4}-\d{2}-\d{2}$/.test(source.retrievedAt) && source.retrievedAt >= "2026-10-24" && source.section && source.revision)).toBe(true);
      expect(Object.isFrozen(pack.sources)).toBe(true);
      expect(pack.sources.some(source => source.url === "https://www.irs.gov/instructions/i8863" && source.retrievedAt === "2026-10-25")).toBe(true);
    }
  });

  it("pins historic Form 4137 evidence and records the annual review template separately", () => {
    const archived2025 = "https://www.irs.gov/pub/irs-prior/f4137--2025.pdf";
    const archived2026 = "https://www.irs.gov/pub/irs-prior/f4137--2026.pdf";
    const current = "https://www.irs.gov/pub/irs-pdf/f4137.pdf";
    const historical = getRulePack(2025);
    const annual = getRulePack(2026);
    expect(historical.sources.map(source => source.url)).toContain(archived2025);
    expect(historical.sources.map(source => source.url)).not.toContain(archived2026);
    expect(annual.sources.map(source => source.url)).toContain(archived2025);
    expect(annual.sources).toContainEqual(expect.objectContaining({
      url: archived2026,
      section: expect.stringContaining("Schedule 2 line 16a"),
      retrievedAt: "2026-11-24",
    }));
    for (const pack of [historical, annual]) {
      expect(pack.sources.map(source => source.url)).not.toContain(current);
      expect(pack.filingQualified).toBe(false);
    }
    expect(annual.calculationStatus).toBe("incomplete");
  });

  it("records the new Form 2210 rate for 2026 without qualifying the annual return", () => {
    const source = "https://www.irs.gov/pub/irs-drop/rr-26-25.pdf";
    const annual = getRulePack(2026);
    expect(annual.sources).toContainEqual(expect.objectContaining({
      url: source,
      section: expect.stringContaining("January 1 through April 15, 2027"),
      retrievedAt: "2026-11-26",
    }));
    expect(getRulePack(2025).sources.map(item => item.url)).not.toContain(source);
    expect(annual.calculationStatus).toBe("incomplete");
    expect(annual.filingQualified).toBe(false);
  });

  it("records the draft 2026 Tax and EIC tables without qualifying the annual return", () => {
    const publication = "https://www.irs.gov/pub/irs-dft/p1040--dft.pdf";
    const instructions = "https://www.irs.gov/pub/irs-dft/i1040gi--dft.pdf#page=54";
    const annual = getRulePack(2026);
    expect(annual.sources).toContainEqual(expect.objectContaining({
      url: publication,
      revision: "2026 draft dated August 28, 2026",
    }));
    expect(annual.sources).toContainEqual(expect.objectContaining({
      url: instructions,
      revision: "2026 draft dated November 24, 2026",
    }));
    expect(getRulePack(2025).sources.map(source => source.url)).not.toContain(publication);
    expect(annual.calculationStatus).toBe("incomplete");
    expect(annual.filingQualified).toBe(false);
  });
  it("keeps both final tax table citations tied to the archived annual publication", () => {
    const historical = {
      url: "https://www.irs.gov/pub/irs-prior/p1040--2025.pdf",
      revision: expect.stringContaining("8ae019bd3b28b07b37e46e18597d8e899222a2224ce7482c015b130033403532"),
    };
    const current = {
      url: "https://www.irs.gov/pub/irs-prior/p1040--2026.pdf",
      revision: expect.stringContaining("c2d2ddd8a3f7a6b4cf7d77b468ff69931e3ef134d855335580e61095b78fe0e9"),
    };
    for (const year of [2025, 2026] as const) {
      const sources = getRulePack(year).sources;
      expect(sources).toContainEqual(expect.objectContaining(historical));
      expect(sources.map(source => source.url)).not.toContain("https://www.irs.gov/pub/irs-pdf/p1040.pdf");
    }
    expect(getRulePack(2026).sources).toContainEqual(expect.objectContaining(current));
    expect(getRulePack(2025).sources.map(source => source.url)).not.toContain(current.url);
  });

  it("records final 2026 table evidence while annual qualification is incomplete", () => {
    const annual = getRulePack(2026);
    const publication = {
      url: "https://www.irs.gov/pub/irs-pdf/p596.pdf",
      revision: expect.stringContaining("e3834ba44254b49098e7d42a21b4df464aa4091e077274e0c03b35bff1cdb262"),
    };
    expect(annual.sources).toContainEqual(expect.objectContaining(publication));
    expect(getRulePack(2025).sources).not.toContainEqual(expect.objectContaining(publication));
    expect(annual.limitations).toEqual(expect.arrayContaining([
      expect.stringMatching(/final 2026 Form 1040 instructions/),
      expect.stringMatching(/Schedule 3-A/),
    ]));
    expect(annual.limitations.join(" ")).not.toMatch(/use draft tables|final 2026 table qualification/i);
    expect(annual.calculationStatus).toBe("incomplete");
    expect(annual.filingQualified).toBe(false);
  });

});
