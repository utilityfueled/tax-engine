/** Spec: spec/federal/ordinary-social-security-only-2026-preview.yaml */
import { describe, expect, it } from "vitest";
import { calculateOrdinarySocialSecurityOnly2026Preview } from "@/engine/forms/ordinary-social-security-only-2026-preview.js";

const primary = { firstName: "Robin", lastName: "Example", ssn: "111-22-3333", dateOfBirth: "1959-04-12", employmentValidSsnIssuedByDueDate: true };
const spouse = { firstName: "Taylor", lastName: "Example", ssn: "222-33-4444", dateOfBirth: "1962-01-02", employmentValidSsnIssuedByDueDate: true };

function statement(owner: "primary" | "spouse", benefits: string, withheld = "0") {
  const person = owner === "primary" ? primary : spouse;
  return { kind: "ssa-1099" as const, owner, sourceTaxYear: 2026, accountReference: `${owner} statement`,
    recipient: `${person.firstName} ${person.lastName}`, beneficiaryTaxIdLast4: person.ssn.slice(-4),
    benefitsPaid: benefits, benefitsRepaid: "0", netBenefits: benefits, federalWithheld: withheld,
    earlierYearBenefits: false, sourceFactsConfirmed: true };
}

function noBenefits(owner: "primary" | "spouse") {
  return { kind: "no-benefits" as const, owner, confirmed: true };
}

function household(filingStatus: "single" | "married_filing_jointly" = "single") {
  const joint = filingStatus === "married_filing_jointly";
  return {
    taxpayer: { taxYear: 2026, filingStatus, primary, ...(joint && { spouse }), dependents: [],
      address: { street: "42 Example Road", city: "Columbus", state: "OH", zip: "43215" } },
    standardDeductionFacts: { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
      nonresidentAlien: false, dualStatusAlien: false, shortTaxYear: false,
      ...(joint && { spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeathDate: null }) },
    onlySocialSecurityAndStandardDeductionConfirmed: true,
    scope: "complete-year" as const,
    observedThrough: "2026-12-31",
    asOfDate: "2027-01-19",
  };
}

const estimate = (benefits: string, federalWithheld = "0") => calculateOrdinarySocialSecurityOnly2026Preview({
  ...household(), sources: [statement("primary", benefits, federalWithheld)],
});

const money = (result: ReturnType<typeof estimate>) => Object.fromEntries(Object.entries(result.amounts).map(([key, value]) => [key, value.toFixed()]));

describe("ordinary provisional 2026 SSA-only preview", () => {
  it("uses the IRS single base threshold and preserves taxable benefits above it", () => {
    expect(money(estimate("50000"))).toMatchObject({ netBenefits: "50000", taxableBenefits: "0", agi: "0", tax: "0" });
    expect(money(estimate("60000"))).toMatchObject({ netBenefits: "60000", taxableBenefits: "2500", agi: "2500", taxableIncome: "0", tax: "0" });
  });

  it("combines both spouses before rounding and applies the joint 50 and 85 percent tiers", () => {
    const joint = household("married_filing_jointly");
    const combined = (first: string, second: string) => money(calculateOrdinarySocialSecurityOnly2026Preview({
      ...joint, sources: [statement("spouse", second), statement("primary", first)],
    }));
    expect(combined("32000.25", "32000.25")).toMatchObject({ netBenefits: "64001", taxableBenefits: "0" });
    expect(combined("32000", "33000")).toMatchObject({ netBenefits: "65000", taxableBenefits: "250" });
    expect(combined("60000", "60000")).toMatchObject({ netBenefits: "120000", taxableBenefits: "19600", agi: "19600", tax: "0" });
  });

  it("uses the indexed standard and enhanced senior deductions without confusing taxable benefits with tax", () => {
    const joint = household("married_filing_jointly");
    const actual = { ...joint, taxpayer: { ...joint.taxpayer, spouse: { ...spouse, dateOfBirth: "1962-01-01" } },
      sources: [statement("spouse", "60000"), statement("primary", "60000")] };
    expect(money(calculateOrdinarySocialSecurityOnly2026Preview(actual))).toMatchObject({
      taxableBenefits: "19600", standardDeduction: "35500", enhancedSeniorDeduction: "12000", taxableIncome: "0", tax: "0",
    });
    expect(money(estimate("60000"))).toMatchObject({ standardDeduction: "18150", enhancedSeniorDeduction: "6000" });
  });

  it("requires a distinct actual beneficiary or explicit no-benefits answer for each owner", () => {
    const joint = household("married_filing_jointly");
    const valid = [noBenefits("primary"), statement("spouse", "27000", "75")];
    expect(money(calculateOrdinarySocialSecurityOnly2026Preview({ ...joint, sources: valid }))).toMatchObject({ netBenefits: "27000", withholding: "75" });
    for (const sources of [[valid[1]], [valid[1], valid[1]], [noBenefits("primary"), noBenefits("spouse")],
      [valid[0], { ...valid[1], recipient: "Robin Example" }], [valid[0], { ...valid[1], beneficiaryTaxIdLast4: "3333" }],
      [statement("primary", "10000"), { ...valid[1], accountReference: " PRIMARY  statement " }]]) {
      expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...joint, sources })).toThrow();
    }
    expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...household(), sources: [valid[1]] })).toThrow();
  });

  it("rejects unresolved SSA source and household facts", () => {
    const base = { ...household(), sources: [statement("primary", "40000")] };
    for (const patch of [{ earlierYearBenefits: true }, { benefitsRepaid: "1", netBenefits: "39999" }, { netBenefits: "39999.99" },
      { sourceTaxYear: 2025 }, { federalWithheld: "40000.01" }, { federalWithheld: undefined }, { sourceFactsConfirmed: false },
      { benefitsPaid: "0", netBenefits: "0" }]) {
      expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...base, sources: [{ ...base.sources[0], ...patch }] })).toThrow();
    }
    expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...base, onlySocialSecurityAndStandardDeductionConfirmed: false })).toThrow();
    expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...base, otherIncome: "1" })).toThrow();
    expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...base, standardDeductionFacts: { ...base.standardDeductionFacts, primaryCanBeClaimedAsDependent: true } })).toThrow();
  });

  it("preserves exact combined Box 6 withholding and still prompts review for a sub-dollar amount", () => {
    const joint = calculateOrdinarySocialSecurityOnly2026Preview({ ...household("married_filing_jointly"),
      sources: [statement("primary", "30000", "0.25"), statement("spouse", "32000", "0.25")] });
    expect(money(joint)).toMatchObject({ exactWithholding: "0.5", withholding: "1", tax: "0", refund: "1", balanceDue: "0" });
    expect(joint.filingReview).toBe("review-withholding-refund");
    const single = estimate("25000", "0.01");
    expect(money(single)).toMatchObject({ exactWithholding: "0.01", withholding: "0", refund: "0" });
    expect(single.filingReview).toBe("review-withholding-refund");
  });

  it("keeps an observed period provisional and refuses a premature full-year claim", () => {
    const base = { ...household(), sources: [statement("primary", "16500", "25")] };
    expect(calculateOrdinarySocialSecurityOnly2026Preview({ ...base, scope: "observed-to-date", observedThrough: "2026-06-30", asOfDate: "2026-07-02" })).toMatchObject({
      status: "provisional-federal-estimate", scope: "observed-to-date", observedThrough: "2026-06-30", filingReview: "incomplete-year",
    });
    for (const dates of [{ observedThrough: "2026-06-30" }, { asOfDate: "2026-12-30" }, { observedThrough: "2025-12-31" }, { observedThrough: "2026-02-29" }]) {
      expect(() => calculateOrdinarySocialSecurityOnly2026Preview({ ...base, ...dates })).toThrow();
    }
  });

  it("flags the complete-year general income threshold before suggesting optional withholding review", () => {
    const base = household();
    // A deliberately high worksheet stress input exercises the published regular tax table.
    const high = calculateOrdinarySocialSecurityOnly2026Preview({ ...base,
      taxpayer: { ...base.taxpayer, primary: { ...primary, dateOfBirth: "1964-04-12" } }, sources: [statement("primary", "100000", "250")] });
    expect(money(high)).toMatchObject({ taxableBenefits: "18100", standardDeduction: "16100", taxableIncome: "2000", tax: "201", refund: "49", balanceDue: "0" });
    expect(high.filingReview).toBe("review-income-threshold");
    expect(estimate("60000").filingReview).toBe("below-general-income-threshold");
  });
});
