// Spec: spec/federal/form-1099-r.yaml, 2025-box2a-ordinary, 2025-box2a-survivor, 2025-box2a-early-disability.
import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/public-federal-return.js";
import { calculateForm1099R, getForm1099RTaxabilitySource } from "@/engine/forms/form-1099-r.js";
import { parseInput } from "@/ingest/loader.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { disabilityPensionSource } from "../fixtures/form1099r-disability-source.js";

type Statement = NonNullable<TaxYearInput["form1099R"]>[number];

const scenarios = [
  { code: "1", dateOfBirth: "1990-01-15", age: 35, costInPlan: "36000", additionalTax: "480" },
  { code: "7", dateOfBirth: "1960-01-15", age: 65, costInPlan: "26000", additionalTax: undefined },
];

function parsed(scenario: (typeof scenarios)[number], overrides: Partial<Statement> = {}) {
  const original = {
    taxYear: 2025 as const,
    payer: "Fictional qualified employer retirement annuity",
    payerTin: "112345678",
    accountReference: "Synthetic annuity account",
    accountHolder: "primary" as const,
    distributionCode: scenario.code,
    iraSepSimple: false,
    grossDistribution: "6000",
    taxableAmountNotDetermined: true,
    federalWithheld: "125",
  };
  const primary = { ...simpleW2Fixture.taxpayer.primary, dateOfBirth: scenario.dateOfBirth };
  const taxableAmount = overrides.taxableAmount;
  const timing = scenario.code === "3" && taxableAmount === "4200" ? disabilityPensionSource(
    { ...original, taxableAmount, taxableAmountNotDetermined: overrides.taxableAmountNotDetermined },
    primary, overrides.disabilityPensionBeforeMinimumRetirementAge ? "2025-07-31" : "2025-08-02",
  ) : undefined;
  return parseInput({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, primary },
    form1099R: [{
      ...original,
      ...(timing && { disabilityPensionSource: timing }),
      ...overrides,
    }],
  });
}

function line(result: ReturnType<typeof calculateFederalTax>, form: string, id: string) {
  return result.allLines.find(entry => entry.form === form && entry.line === id)?.value.toString();
}

const missingWorksheet = "2025 Form 1099-R pension with checked Box 2b and missing Box 2a requires a supported taxable-amount worksheet";
const survivor = { ...scenarios[1], code: "4" };
const earlyOrDisabilityPensions = [
  { name: "Code 2 early pension", scenario: { ...scenarios[0], code: "2" }, beforeMinimumRetirementAge: false },
  { name: "Code 3 disability pension before minimum retirement age", scenario: { ...scenarios[0], code: "3" }, beforeMinimumRetirementAge: true },
  { name: "Code 3 disability pension at or after minimum retirement age", scenario: { ...scenarios[1], code: "3" }, beforeMinimumRetirementAge: false },
];

it.each(earlyOrDisabilityPensions)("holds a dated 2025 $name with no amount or supported method", ({ scenario, beforeMinimumRetirementAge }) => {
  for (const taxableAmountNotDetermined of [true, false, undefined]) {
    for (const employeeContributions of [undefined, "1200"]) {
      const input = parsed(scenario, {
        taxableAmountNotDetermined, employeeContributions,
        disabilityPensionBeforeMinimumRetirementAge: beforeMinimumRetirementAge,
      });
      expect(input.form1099R?.[0]?.taxableAmount).toBeUndefined();
      expect(input.form1099R?.[0]?.taxableAmountNotDetermined).toBe(taxableAmountNotDetermined);
      expect(() => calculateFederalTax(input)).toThrow(`Code ${scenario.code} pension requires the actual Box 2a`);
    }
  }
});

it.each(earlyOrDisabilityPensions)("reports known amounts in the existing lines for a dated 2025 $name", ({ scenario, beforeMinimumRetirementAge }) => {
  for (const taxableAmount of ["4200", "0"]) {
    const input = parsed(scenario, {
      taxableAmount, taxableAmountNotDetermined: false,
      disabilityPensionBeforeMinimumRetirementAge: beforeMinimumRetirementAge,
    });
    const result = calculateFederalTax(input);
    expect(line(result, "1040", "1h") ?? "0").toBe(beforeMinimumRetirementAge ? taxableAmount : "0");
    expect(line(result, "1040", "5a")).toBe(beforeMinimumRetirementAge ? "0" : "6000");
    expect(line(result, "1040", "5b")).toBe(beforeMinimumRetirementAge ? "0" : taxableAmount);
    expect(line(result, "1040", "25b")).toBe("125");
    expect(line(result, "Form 5329", "4") ?? "0").toBe("0");
  }
});

it("uses a complete dated Code 2 Simplified Method worksheet", () => {
  const { scenario } = earlyOrDisabilityPensions[0];
  const input = parsed(scenario, {
    simplifiedMethodCostInPlan: scenario.costInPlan,
    simplifiedMethodAnnuityStartingDate: "2025-01-15",
    simplifiedMethodPrimaryAnnuitantAgeAtStartingDate: scenario.age,
    simplifiedMethodPaymentsReceivedThisYear: 12,
    simplifiedMethodPriorYearRecovered: "0",
  });
  const result = calculateFederalTax(input);
  expect(line(result, "1040", "5a")).toBe("6000");
  expect(line(result, "1040", "5b")).toBe("4800");
  expect(line(result, "1040", "25b")).toBe("125");
});

it("holds dated 2025 survivor pension taxability when no amount or supported method is supplied", () => {
  for (const taxableAmountNotDetermined of [true, false, undefined]) {
    for (const employeeContributions of [undefined, "1200"]) {
      const input = parsed(survivor, { taxableAmountNotDetermined, employeeContributions });
      expect(input.form1099R?.[0]?.taxableAmount).toBeUndefined();
      expect(input.form1099R?.[0]?.taxableAmountNotDetermined).toBe(taxableAmountNotDetermined);
      expect(() => calculateFederalTax(input)).toThrow(/Code 4 survivor pension requires the actual Box 2a/);
    }
  }
});

it("reports known survivor pension amounts and a supported Simplified Method", () => {
  for (const [overrides, expectedTaxable] of [
    [{ taxableAmount: "0" }, "0"],
    [{ taxableAmount: "4200", taxableAmountNotDetermined: false }, "4200"],
    [{
      simplifiedMethodCostInPlan: survivor.costInPlan,
      simplifiedMethodAnnuityStartingDate: "2025-01-15",
      simplifiedMethodPrimaryAnnuitantAgeAtStartingDate: survivor.age,
      simplifiedMethodPaymentsReceivedThisYear: 12,
      simplifiedMethodPriorYearRecovered: "0",
    }, "4800"],
  ] as const) {
    const result = calculateFederalTax(parsed(survivor, overrides));
    expect(line(result, "1040", "5a")).toBe("6000");
    expect(line(result, "1040", "5b")).toBe(expectedTaxable);
    expect(line(result, "1040", "25b")).toBe("125");
    expect(line(result, "Form 5329", "4") ?? "0").toBe("0");
  }
});

it.each(scenarios)("holds a dated 2025 Code $code pension with checked Box 2b and omitted Box 2a", scenario => {
  const input = parsed(scenario);
  const statement = input.form1099R?.[0];
  expect(statement?.taxableAmountNotDetermined).toBe(true);
  expect(statement?.taxableAmount).toBeUndefined();
  expect(() => calculateFederalTax(input)).toThrow(missingWorksheet);
});

it.each(scenarios)("holds a dated 2025 Code $code pension with unchecked Box 2b and omitted Box 2a", scenario => {
  for (const employeeContributions of [undefined, "0"]) {
    const input = parsed(scenario, { taxableAmountNotDetermined: false, employeeContributions });
    expect(input.form1099R?.[0]?.taxableAmountNotDetermined).toBe(false);
    expect(input.form1099R?.[0]?.taxableAmount).toBeUndefined();
    expect(() => calculateFederalTax(input)).toThrow(/unchecked Box 2b and missing Box 2a/);
  }
});

it.each(scenarios)("holds dated 2025 Code $code when Box 2a and Box 2b are both unknown", scenario => {
  for (const employeeContributions of [undefined, "0", "1200"]) {
    const input = parsed(scenario, { taxableAmountNotDetermined: undefined, employeeContributions });
    expect(input.form1099R?.[0]?.taxableAmount).toBeUndefined();
    expect(input.form1099R?.[0]?.taxableAmountNotDetermined).toBeUndefined();
    expect(() => calculateFederalTax(input)).toThrow(/unknown Box 2b and missing Box 2a/);
  }
});

it.each(scenarios)("holds dated 2025 Code $code with unknown IRA or pension classification", scenario => {
  for (const source of [
    { taxableAmountNotDetermined: undefined },
    { taxableAmount: "6000", taxableAmountNotDetermined: false },
    { taxableAmount: "0", taxableAmountNotDetermined: false },
    { employeeContributions: "1200", taxableAmountNotDetermined: false },
    pensionWorksheet(scenario),
  ]) {
    const input = parsed(scenario, { ...source, iraSepSimple: undefined });
    expect(input.form1099R?.[0]?.iraSepSimple).toBeUndefined();
    expect(() => calculateFederalTax(input)).toThrow(/requires the actual IRA\/SEP\/SIMPLE checkbox/);
  }
});

it.each(scenarios)("preserves the historical positive Box 5 exception for Code $code", scenario => {
  const employeeContributions = "1200";
  const unchecked = parsed(scenario, { employeeContributions, taxableAmountNotDetermined: false });
  const result = calculateFederalTax(unchecked);
  expect(line(result, "1040", "5b")).toBe("4800");
  expect(line(result, "1040", "25b")).toBe("125");
  expect(line(result, "Form 5329", "4")).toBe(scenario.additionalTax);
  expect(() => calculateFederalTax(parsed(scenario, { employeeContributions }))).toThrow(missingWorksheet);
});

it("preserves the original schema rejection for an incomplete Simplified Method worksheet", () => {
  expect(() => parsed(scenarios[1], { simplifiedMethodCostInPlan: "26000", simplifiedMethodPaymentsReceivedThisYear: 12 }))
    .toThrow("Simplified Method expected payments are required");
});

function pensionWorksheet(scenario: (typeof scenarios)[number]) {
  return {
    simplifiedMethodCostInPlan: scenario.costInPlan,
    simplifiedMethodAnnuityStartingDate: "2025-01-15",
    simplifiedMethodPrimaryAnnuitantAgeAtStartingDate: scenario.age,
    simplifiedMethodPaymentsReceivedThisYear: 12,
  };
}

it.each(scenarios)("uses a complete Simplified Method worksheet for dated 2025 Code $code", scenario => {
  for (const taxableAmountNotDetermined of [true, false]) {
    const input = parsed(scenario, { ...pensionWorksheet(scenario), taxableAmountNotDetermined });
    const statement = input.form1099R?.[0];
    if (!statement) throw new Error("The parsed pension original is required");
    expect(getForm1099RTaxabilitySource(statement).source).toBe("supported-method");
    const result = calculateFederalTax(input);
    expect(line(result, "1040", "5a")).toBe("6000");
    expect(line(result, "1040", "5b")).toBe("4800");
    expect(line(result, "1040", "25b")).toBe("125");
    expect(line(result, "Form 5329", "4")).toBe(scenario.additionalTax);
  }
});

it.each(scenarios)("uses a supported dated Code $code worksheet with unknown Box 2b", scenario => {
  const input = parsed(scenario, { ...pensionWorksheet(scenario), taxableAmountNotDetermined: undefined });
  const result = calculateFederalTax(input);
  // Publication 575 Table 1 gives 360 payments at 35 and 260 at 65. Both worksheets
  // recover $100 per month or $1,200 in 2025. Form 5329 taxes Code 1's $4,800 at 10%.
  expect(line(result, "1040", "5a")).toBe("6000");
  expect(line(result, "1040", "5b")).toBe("4800");
  expect(line(result, "1040", "25b")).toBe("125");
  expect(line(result, "Form 5329", "4")).toBe(scenario.additionalTax);
});

it.each(scenarios)("preserves the documented IRA and actual withholding for dated Code $code", scenario => {
  const original = { taxableAmount: "6000", taxableAmountNotDetermined: false };
  const ira = calculateFederalTax(parsed(scenario, { ...original, iraSepSimple: true }));
  expect(line(ira, "1040", "4b")).toBe("6000");
  expect(line(ira, "1040", "5b")).toBe("0");
  expect(line(ira, "1040", "25b")).toBe("125");
  const pension = calculateFederalTax(parsed(scenario, { ...original, iraSepSimple: false }));
  expect(line(pension, "1040", "4b")).toBe("0");
  expect(line(pension, "1040", "5b")).toBe("6000");
  expect(line(pension, "1040", "25b")).toBe("125");
});

it.each(["6000", "4800", "0"])("preserves a printed Box 2a amount of %s", taxableAmount => {
  for (const taxableAmountNotDetermined of [true, false, undefined]) {
    const result = calculateFederalTax(parsed(scenarios[1], { taxableAmount, taxableAmountNotDetermined }));
    expect(line(result, "1040", "5b")).toBe(taxableAmount);
    expect(line(result, "1040", "25b")).toBe("125");
  }
});

it("preserves source-year validation, undated originals and the direct worksheet preview", () => {
  expect(() => calculateFederalTax(parsed(scenarios[1], { taxYear: 2024 }))).toThrow("Form 1099-R source year must match the 2025 return");
  const undated = calculateFederalTax(parsed(scenarios[1], { taxYear: undefined }));
  expect(line(undated, "1040", "5b")).toBe("6000");
  for (const scenario of scenarios) {
    const legacy = calculateFederalTax(parsed(scenario, { taxYear: undefined, iraSepSimple: undefined, taxableAmountNotDetermined: undefined }));
    expect(line(legacy, "1040", "5b")).toBe("6000");
    expect(line(legacy, "1040", "25b")).toBe("125");
  }
  expect(calculateForm1099R(parsed(scenarios[1]).form1099R).pensionTaxable.toString()).toBe("6000");
});

it.each(["6", "G"])("preserves known Code %s treatment with blank Box 2a", distributionCode => {
  for (const taxableAmountNotDetermined of [true, false]) {
    const result = calculateFederalTax(parsed(scenarios[1], { distributionCode, taxableAmountNotDetermined, federalWithheld: "0" }));
    expect(line(result, "1040", "5b")).toBe("0");
    expect(line(result, "Form 5329", "4")).toBeUndefined();
  }
});
