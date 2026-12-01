// Spec: spec/federal/itemized-deduction-limit.yaml
// Inject draft constants only in this focused test; production getConstants(2026) remains gated.
import { describe, it, expect, vi } from "vitest";
vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateFederalTax as calculatePublicFederalTax, parseInput } from "@/index.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { mortgageInput, mortgageLoan } from "../fixtures/mortgage-source.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
// These synthetic itemization scenarios have a confirmed full-year2025 US-resident return with no tax liability.
// Keep estimated-tax penalties outside these deduction examples.
const form2210 = {calendarYearTaxpayer:true,residentReturn:true,farmerOrFisher:false,disasterReliefClaimed:false,waiverRequested:false,
  calculationMethod:"regular",withholdingMethod:"equal-installments",priorYearTaxStatus:"no-tax-liability",priorYearFullYear:true,
  priorYearResidentAllYear:true,priorYearTaxForForm2210:"0",priorYearTaxComputationConfirmed:true};
const base = { ...simpleW2Fixture,form2210, taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 }, w2s: [{ ...simpleW2Fixture.w2s[0], wages: "700000" }] };
const actualMortgage = (interest: string) => {
  const source = mortgageInput([mortgageLoan({interestPaid:interest,balance:{method:"highest_balance",amount:"100000",sourceReference:"Actual synthetic maximum"}})]);
  if (!source.mortgageInterestWorksheet) throw new Error("Missing synthetic mortgage worksheet");
  return {form1098:source.form1098.map(form=>({...form,taxYear:2026})),mortgageInterestWorksheet:{...source.mortgageInterestWorksheet,sourceTaxYear:2026}};
};

function directReitStatement(ordinaryDividends: string, section199ADividends = ordinaryDividends, account = 1, relatedPaymentAmount = "0") {
  return {
    taxYear: 2026, payer: "Synthetic Broker", accountReference: `Synthetic account ${account}`,
    ordinaryDividends, section199ADividends,
    directReitDividendFacts: {
      sourceTaxYear: 2026, sourceAsOfDate: "2026-07-30", sourceReference: `Synthetic original ${account}`,
      sourceFactsConfirmed: true, securityIdentifier: "SYNTHETIC-REIT", issuerName: "Synthetic REIT",
      originalBox5Amount: section199ADividends, acquiredOn: "2026-04-30", exDividendOn: "2026-06-15",
      paidOn: "2026-06-30", heldThrough: "2026-06-15", positionEnded: true, diminishedRiskDays: 0,
      relatedPaymentAmount, singleDirectReitDistributionConfirmed: true,
    },
  };
}

const reitCashReturn = (amount: string) => ({
  ...base,
  w2s: [],
  form1099Div: [directReitStatement("1000000")],
  donations: [{
    organization: "Synthetic public charity", type: "cash", amount, dateOfDonation: "2026-01-01",
    qualifiedOrganization: true, supportingOrganization: false, donorAdvisedFund: false, recipientCategory: "fifty-percent",
  }],
});

describe("2026 federal itemized limitation integration", () => {
  it("reduces itemized deductions after the charitable floor without changing AGI", () => {
    const input = TaxYearInputSchema.parse({ ...base, donations: [{ organization: "Synthetic public charity", type: "cash", amount: "103500", dateOfDonation: "2026-01-01", qualifiedOrganization: true, supportingOrganization: false, donorAdvisedFund: false, isPrivateFoundation: false, recipientCategory: "fifty-percent" as const }] });
    const result = calculateFederalTax(input);
    expect(result.agi.toString()).toBe("700000");
    expect(result.itemizedDeductionReduction?.toString()).toBe("3211");
    expect(result.deductionAmount.toString()).toBe("96789");
    expect(result.taxableIncome.toString()).toBe("603211");
    expect(result.form6251?.amti.toString()).toBe("600000");
  });
  it("switches to standard deduction when the overall limit makes it larger", () => {
    const input = TaxYearInputSchema.parse({ ...base, ...actualMortgage("16500") });
    const result = calculateFederalTax(input);
    expect(result.deductionUsed).toBe("standard");
    expect(result.deductionAmount.toString()).toBe("16100");
  });
  it("reconciles 2026 monthly mortgage balances with origination and observed month ends", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    try {
      const observed = [7, 8, 9, 10].map(month => ({ month, amount: "900000" }));
      const replay = (balances: { month: number; amount: string }[], year = 2026) => {
        const source = actualMortgage("40000.10");
        const originationDate = `${year}-07-15`;
        if (!source.mortgageInterestWorksheet) throw new Error("Expected the original mortgage worksheet");
        return parseInput(JSON.parse(JSON.stringify({ ...base, taxpayer: { ...base.taxpayer, taxYear: year },
          form1098: source.form1098.map(form => ({ ...form, taxYear: year, mortgageOriginationDate: originationDate })),
          mortgageInterestWorksheet: { ...source.mortgageInterestWorksheet, sourceTaxYear: year,
            loans: source.mortgageInterestWorksheet.loans.map(loan => ({ ...loan, originationDate,
              balance: { method: "monthly", qualifiedHomeMonths: balances.map(row => row.month), balances },
            })) },
        })));
      };
      const calculate = (input: ReturnType<typeof replay>, asOfDate?: string) =>
        calculatePublicFederalTax(input, { asOfDate }).scheduleA.mortgageWorksheet;
      const baseline = replay(observed);
      expect(calculate(baseline, "2026-10-31").line8a.toFixed()).toBe("33320");
      expect.soft(() => calculate(baseline, "2026-10-30")).toThrow(/month.*observ/i);
      expect.soft(() => calculate(baseline, "2026-11-31")).toThrow(/valid.*observation/i);
      expect.soft(() => calculate(baseline, "2026-12-01")).toThrow(/valid.*observation/i);

      const confirmedZero = replay([...observed, { month: 11, amount: "0" }]);
      expect(calculate(confirmedZero, "2026-11-30").line8a.toFixed()).toBe("40000");
      expect.soft(() => calculate(confirmedZero, "2026-11-29")).toThrow(/month.*observ/i);
      const projection = [...observed, { month: 12, amount: "100000" }];
      expect.soft(() => calculate(replay(projection), "2026-11-30")).toThrow(/month.*observ/i);
      expect(calculate(replay(projection)).line8a.toFixed()).toBe("40000");
      expect(calculate(replay(projection, 2025), "2025-11-30").line8a.toFixed()).toBe("40000");
      const impossible = replay([{ month: 6, amount: "100000" }, ...observed]);
      expect.soft(() => calculate(impossible)).toThrow(/month.*origination/i);
      expect.soft(() => calculate(impossible, "2026-11-30")).toThrow(/month.*origination/i);
      // June was a confirmed qualified-home month without debt. Average 4 × $900,000 over five months.
      const priorZero = replay([{ month: 6, amount: "0.00" }, ...observed]);
      expect(calculate(priorZero, "2026-11-30").line8a.toFixed()).toBe("40000");
      expect(calculate(priorZero).line8a.toFixed()).toBe("40000");
    } finally {
      vi.useRealTimers();
    }
  });
  it("requires observed current-year 2026 mortgage points payments on public replay", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    try {
      const replay = (paidDate: string, use: "purchase" | "build" | "improve", year = 2026, paid = "100.10", serviceFees = "0") => {
        const source = actualMortgage("23000"), origination = `${year}-02-03`;
        return parseInput(JSON.parse(JSON.stringify({ ...base,
          taxpayer: { ...base.taxpayer, taxYear: year },
          form1098: source.form1098.map(form => ({ ...form, taxYear: year, pointsPaid: paid, mortgageOriginationDate: origination })),
          mortgageInterestWorksheet: { ...source.mortgageInterestWorksheet, sourceTaxYear: year,
            loans: source.mortgageInterestWorksheet.loans.map(loan => ({ ...loan, originationDate: origination, pointsPaid: paid, pointsNotInterest: serviceFees, points: {
              method: "current_year", buyBuildOrImproveMainHome: use, paidDate,
              cashMethod: true, establishedPractice: true, withinUsualAmount: true, notServiceFees: true,
              ownFundsSufficient: true, percentageOfPrincipal: use !== "improve", onSettlementStatement: use !== "improve", fullDeductionElected: true,
            } })) },
        })));
      };
      const calculate = (input: ReturnType<typeof replay>, asOfDate?: string) =>
        calculatePublicFederalTax(input, { asOfDate }).scheduleA.mortgageWorksheet;
      const today = "2026-11-29", futureDate = "2026-12-15";
      for (const use of ["purchase", "build", "improve"] as const) {
        const observed = replay(today, use), pending = replay(futureDate, use);
        const sameDay = calculate(observed, today);
        expect(sameDay.sourceDeductions[0]?.pointsBeforeLimit.toFixed(2), use).toBe("100.10");
        expect(sameDay.line8a.toFixed(), use).toBe("23100");
        expect(calculate(pending).line8a.toFixed(), use).toBe("23100");
        expect(calculate(replay("2025-12-15", use, 2025), "2025-11-29").line8a.toFixed(), use).toBe("23100");
        expect(calculate(replay(futureDate, use, 2026, "100.10", "100.10"), today).line8a.toFixed(), use).toBe("23000");

        expect.soft(() => calculate(pending, today), use).toThrow(/points payment date.*observation date/i);
        expect.soft(() => calculate(replay(futureDate, use, 2026, "0.01"), today), use).toThrow(/points payment date.*observation date/i);
        expect.soft(() => calculate(observed, "2026-11-28"), use).toThrow(/points payment date.*observation date/i);
        expect.soft(() => calculate(observed, "2026-11-30"), use).toThrow(/valid observation date/i);
      }
    } finally {
      vi.useRealTimers();
    }
  });
  it("requires dated payments supporting positive ratable mortgage points on public replay", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    try {
      const sameDay = "2026-11-29";
      const replay = (changes: Record<string, unknown> = {}, asOfDate: string | null = sameDay, year = 2026, prior = false, mixed = false) => {
        const source = actualMortgage("23000");
        const origination = mixed ? "2026-10-03" : prior ? `${year - 1}-02-03` : `${year}-02-03`;
        const paid = prior ? "0" : "4800";
        const input = parseInput(JSON.parse(JSON.stringify({ ...base,
          taxpayer: { ...base.taxpayer, taxYear: year },
          form1098: source.form1098.map(form => ({ ...form, taxYear: year, pointsPaid: paid, mortgageOriginationDate: origination })),
          mortgageInterestWorksheet: { ...source.mortgageInterestWorksheet, sourceTaxYear: year,
            loans: source.mortgageInterestWorksheet.loans.map(loan => ({ ...loan, originationDate: origination, pointsPaid: paid,
              ...(mixed ? { loanType: "refinanced_mixed", balance: { method: "category_worksheet", grandfatheredDebt: "0",
                acquisitionDebtBefore2017: "0", acquisitionDebtAfter2017: "100000", excludedDebt: "0", worksheetReference: "Actual synthetic debt categories",
                classificationConfirmed: true, paymentsAppliedInRequiredOrderConfirmed: true } } : {}),
              points: { method: "ratable", originalPoints: "4800", originalPrincipal: "100000", loanTermMonths: 240,
                paymentsInYear: 1, paymentIntervalMonths: 1, unamortizedPointsAtStartOfYear: prior ? "4740" : "0",
                cashMethod: true, comparableLoanTerms: true, pointsAreInterest: true, paidDate: prior ? `${year - 1}-02-03` : `${year}-03-01`, ...changes,
              },
            })),
          },
        })));
        return calculatePublicFederalTax(input, asOfDate === null ? undefined : { asOfDate }).scheduleA.mortgageWorksheet;
      };

      const observed = replay({ paymentDates: [sameDay] });
      expect(observed.sourceDeductions[0]?.pointsBeforeLimit.toFixed()).toBe("20");
      expect(observed.line8a.toFixed()).toBe("23020");
      expect(replay({ paymentDates: ["2026-02-03"], paidDate: "2026-02-03" }).deductiblePoints.toFixed()).toBe("20");
      expect(replay({ paymentDates: ["2026-09-04", sameDay], paymentsInYear: 2 }).deductiblePoints.toFixed()).toBe("40");
      expect(replay({ paymentDates: [sameDay, sameDay], paymentsInYear: 2 }).deductiblePoints.toFixed()).toBe("40");
      expect(replay({ paymentDates: [sameDay] }, sameDay, 2026, true).line8c.toFixed()).toBe("20");
      expect(replay({ paymentDates: [sameDay], unamortizedPointsAtStartOfYear: "0.01" }, sameDay, 2026, true).sourceDeductions[0]?.pointsBeforeLimit.toFixed()).toBe("0.01");
      expect(replay({ paymentDates: ["2026-03-01"], pointsLoanOriginationDate: "2025-02-03" }, sameDay, 2026, true, true).line8c.toFixed()).toBe("20");
      expect(replay({ paidDate: "2026-01-31", paymentDates: ["2026-02-03"], pointsLoanOriginationDate: "2026-02-03" }, sameDay, 2026, false, true).line8a.toFixed()).toBe("23020");
      expect(replay({ paymentsInYear: 0, paidDate: "2026-12-15" }).deductiblePoints.toFixed()).toBe("0");
      expect(replay({ unamortizedPointsAtStartOfYear: "0" }, sameDay, 2026, true).deductiblePoints.toFixed()).toBe("0");
      expect(replay({}, sameDay, 2025).deductiblePoints.toFixed()).toBe("20");
      expect(replay({ paidDate: "2026-12-15" }, null).deductiblePoints.toFixed()).toBe("20");

      expect.soft(() => replay()).toThrow(/documented loan payment date.*reported.*count/i);
      expect.soft(() => replay({ unamortizedPointsAtStartOfYear: "0.01" }, sameDay, 2026, true)).toThrow(/documented loan payment date.*reported.*count/i);
      expect.soft(() => replay({ paymentDates: [sameDay, sameDay] })).toThrow(/documented loan payment date.*reported.*count/i);
      expect.soft(() => replay({ paidDate: "2026-12-15", paymentDates: [sameDay] })).toThrow(/before the points were paid/i);
      expect.soft(() => replay({ paymentDates: ["2026-02-28"] })).toThrow(/before the points were paid/i);
      expect.soft(() => replay({ paidDate: "2026-01-31", paymentDates: ["2026-02-01"] })).toThrow(/before the points loan originated/i);
      expect.soft(() => replay({ paidDate: "2026-01-31", paymentDates: [sameDay] })).toThrow(/points paid before the represented original loan date.*actual prior-loan or refinancing history/i);
      expect.soft(() => replay({ paymentDates: [sameDay] }, "2026-11-28")).toThrow(/loan payment date.*observation date/i);
      expect.soft(() => replay({ paymentDates: [sameDay] }, "2026-11-30")).toThrow(/valid observation date/i);
      expect.soft(() => replay({ paymentDates: ["2025-12-15"] }, sameDay, 2026, true)).toThrow(/actual 2026 mortgage loan payment date/i);
      expect.soft(() => replay({ paymentDates: ["2026-11-31"] })).toThrow(/actual 2026 mortgage loan payment date/i);
      expect.soft(() => replay({ paymentDates: [sameDay] }, sameDay, 2026, true, true)).toThrow(/actual origination date of the points loan/i);
    } finally {
      vi.useRealTimers();
    }
  });
  it("requires observed payoff evidence for completed 2026 mortgage points on public replay", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    try {
      const completed = { method: "completed_amortization", deductibleAmountBeforeLimit: "800.25", unamortizedPointsAvailable: "800.25",
        sourceTaxYear: 2026, worksheetReference: "Fictional reviewed points ledger", serviceFeesExcludedConfirmed: true, reportedOnCurrentForm1098: false };
      const termination = (endingDate: string) => ({ kind: "early_termination", endingDate, sameLenderRefinance: false });
      const spreading = (refinanceDate: string) => ({ kind: "same_lender_refinancing", refinanceDate });
      const replay = (completion?: Record<string, unknown>, year = 2026, deduction = "800.25") => {
        const source = actualMortgage("23000");
        return parseInput(JSON.parse(JSON.stringify({ ...base,
          taxpayer: { ...base.taxpayer, taxYear: year },
          form1098: source.form1098.map(form => ({ ...form, taxYear: year })),
          mortgageInterestWorksheet: { ...source.mortgageInterestWorksheet, sourceTaxYear: year,
            loans: source.mortgageInterestWorksheet.loans.map(loan => ({ ...loan, points: {
              ...completed, sourceTaxYear: year, completion, deductibleAmountBeforeLimit: deduction,
            } })) },
        })));
      };
      const calculate = (input: ReturnType<typeof replay>, asOfDate?: string) =>
        calculatePublicFederalTax(input, { asOfDate }).scheduleA.mortgageWorksheet.line8c.toFixed();
      const today = "2026-11-29", observed = replay(termination(today)), pending = replay(termination("2026-12-31"));
      const observedRefinance = replay(spreading(today), 2026, "27.25"), pendingRefinance = replay(spreading("2026-12-31"), 2026, "27.25");
      expect(calculate(observed, today)).toBe("800");
      expect(calculate(pending)).toBe("800");
      expect(calculate(replay(undefined, 2025), "2025-10-01")).toBe("800");
      expect(calculate(observedRefinance, today)).toBe("27");
      expect(calculate(pendingRefinance)).toBe("27");
      expect(calculate(replay({ kind: "ongoing_amortization" }, 2026, "40.25"), today)).toBe("40");
      expect(calculate(replay(undefined, 2026, "0"), today)).toBe("0");

      expect(() => calculate(pending, today)).toThrow(/mortgage ending date.*observation date/i);
      expect(() => calculate(observed, "2026-11-28")).toThrow(/mortgage ending date.*observation date/i);
      expect(() => calculate(observed, "2026-11-30")).toThrow(/valid observation date/i);
      expect(() => calculate(replay(termination("2026-11-31")), today)).toThrow(/actual.*mortgage ending date/i);
      expect(() => calculate(replay(), today)).toThrow(/actual completed mortgage points method/i);
      expect(observed.mortgageInterestWorksheet?.loans[0]?.points).toMatchObject({ completion: termination(today), deductibleAmountBeforeLimit: "800.25" });
      expect(() => calculate(pendingRefinance, today)).toThrow(/mortgage refinance date.*observation date/i);
      expect(() => calculate(observedRefinance, "2026-11-28")).toThrow(/mortgage refinance date.*observation date/i);
      expect(() => calculate(replay(spreading(""), 2026, "27.25"), today)).toThrow(/actual.*mortgage refinance date/i);
      expect(observedRefinance.mortgageInterestWorksheet?.loans[0]?.points).toMatchObject({ completion: spreading(today), deductibleAmountBeforeLimit: "27.25" });
    } finally {
      vi.useRealTimers();
    }
  });
  it("computes QBI before section 68 and subtracts it from the reduction base", () => {
    const input = TaxYearInputSchema.parse({ ...base, w2s: [], form1099Div: [directReitStatement("700000")], ...actualMortgage("100000") });
    const result = calculateFederalTax(input);
    expect(result.form8995A?.qbiDeduction.toString()).toBe("120000");
    expect(result.itemizedDeductionReduction?.toString()).toBe("0");
    expect(result.taxableIncome.toString()).toBe("480000");
  });
  it("rejects unimplemented NOL coordination for 2026", () => {
    expect(() => calculateFederalTax(TaxYearInputSchema.parse({ ...base, priorYear: { nolCarryforward: "1000" } }))).toThrow(/NOL.*coordination/i);
  });
  it("recomputes a taxable-income-limited QBI deduction after switching to standard", () => {
    const input = TaxYearInputSchema.parse({ ...base, w2s: [], form1099Div: [directReitStatement("1000000")], ...actualMortgage("16500") });
    const result = calculateFederalTax(input);
    expect(result.deductionUsed).toBe("standard");
    expect(result.form8995A?.qbiDeduction.toString()).toBe("196780");
    expect(result.taxableIncome.toString()).toBe("787120");
  });

  // spec/federal/itemized-deduction-limit.yaml, automatic-reit-cash-election
  it.each([
    { gift: "23100", election: undefined, method: "standard", tax: "277296", qbi: "196580", taxable: "786320", itemizedBalance: "-277362" },
    { gift: "25000", election: "automatic", method: "itemized", tax: "276837", qbi: "196000", taxable: "785081", itemizedBalance: "-276837" },
  ])("selects the better completed automatic return for a $gift eligible cash gift", ({ gift, election, method, tax, qbi, taxable, itemizedBalance }) => {
    const raw = { ...reitCashReturn(gift), deductionElection: election };
    const input = parseInput(raw);
    const original = structuredClone(input);
    const automatic = calculatePublicFederalTax(input);
    const elected = calculatePublicFederalTax(parseInput({ ...raw, deductionElection: method }));

    expect(automatic.deductionUsed).toBe(method);
    expect(automatic.totalTax.toFixed()).toBe(tax);
    expect(automatic.form8995A?.qbiDeduction.toFixed()).toBe(qbi);
    expect(automatic.taxableIncome.toFixed()).toBe(taxable);
    const { allLines, ...result } = automatic;
    const { allLines: electedLines, ...electedResult } = elected;
    expect(result).toEqual(electedResult);
    expect(allLines.slice(0, -1)).toEqual(electedLines);
    const comparison = allLines.at(-1);
    expect(comparison).toMatchObject({ form: "Deduction Selection", line: "automatic-comparison" });
    expect(String(comparison?.inputs["Itemized refund less amount owed"])).toBe(itemizedBalance);
    expect(String(comparison?.inputs["Standard refund less amount owed"])).toBe("-277296");
    expect(comparison?.value.toFixed()).toBe(`-${tax}`);
    expect(calculateFederalTax(structuredClone(original))).toEqual(automatic);
    expect(input).toEqual(original);
  });

  it("compares the same automatic REIT cash return with a zero charity row", () => {
    const raw = reitCashReturn("23100");
    const result = calculatePublicFederalTax(parseInput({ ...raw, donations: [...raw.donations, {
      organization: "Synthetic unused charity", type: "cash", amount: "0.00", dateOfDonation: "2026-01-02",
      qualifiedOrganization: true, supportingOrganization: false, donorAdvisedFund: false,
    }] }));
    const baseline = calculatePublicFederalTax(parseInput(raw));
    expect(result.deductionUsed).toBe("standard");
    expect(result.totalTax.toFixed()).toBe("277296");
    expect(result.taxableIncome).toEqual(baseline.taxableIncome);
    expect(result.allLines.at(-1)).toEqual(baseline.allLines.at(-1));
    expect(result.scheduleA?.charitableSourceDigest).not.toBe(baseline.scheduleA?.charitableSourceDigest);
  });

  // spec/federal/itemized-deduction-limit.yaml, automatic-reit-dividend-precision
  it.each([
    {
      scenario: "matching cents", boxes: [["1000000.01", "1000000.01"]],
      ordinary: "1000000.01", line17: "1000000", method: "standard", balance: "277296",
    },
    {
      scenario: "an exact half dollar", boxes: [["1000000.50", "1000000.50"]],
      ordinary: "1000000.50", line17: "1000001", method: "standard", balance: "277296",
    },
    {
      scenario: "two statements that together reach half a dollar",
      boxes: [["600000.25", "600000.25"], ["400000.25", "400000.25"]],
      ordinary: "1000000.50", line17: "1000001", method: "standard", balance: "277296",
    },
    {
      scenario: "a raw box mismatch that rounds to the same dollar", boxes: [["1000000.01", "1000000.00"]],
      ordinary: "1000000.01", line17: "1000000", method: "itemized", balance: "277362",
    },
    {
      scenario: "a related-payment penny that rounds to the same dollar",
      boxes: [["1000000.00", "1000000.00"], ["0.01", "0.01", "0.01"]],
      ordinary: "1000000.01", line17: "1000000", method: "itemized", balance: "277362",
    },
  ])("reconciles REIT dividend source precision for $scenario", ({ boxes, ordinary, line17, method, balance }) => {
    const raw = {
      ...reitCashReturn("23100"), form1099Div: boxes.map(([ordinaryDividends, section199ADividends, relatedPaymentAmount], index) =>
        directReitStatement(ordinaryDividends, section199ADividends, index + 1, relatedPaymentAmount)),
    };
    const elected = calculatePublicFederalTax(parseInput({ ...raw, deductionElection: method }));
    const automatic = calculatePublicFederalTax(parseInput(raw));

    expect(elected.amountOwed.toFixed()).toBe(balance);
    expect(automatic.totalDividends.toFixed(2)).toBe(ordinary);
    expect(automatic.form8995A?.qualifiedReitDividends.toFixed()).toBe(line17);
    expect(automatic.deductionUsed).toBe(method);
    expect(automatic.amountOwed.toFixed()).toBe(balance);
    expect(automatic.allLines.some(line => line.line === "automatic-comparison")).toBe(method === "standard");
  });

  // spec/federal/itemized-deduction-limit.yaml, explicit-reit-cash-election
  it.each([
    { election: "itemized", deduction: "17122", reduction: "978", charity: "0", qbi: "196380", tax: "277362" },
    { election: "standard", deduction: "16100", reduction: "0", charity: "1000", qbi: "196580", tax: "277296" },
  ])("honors the explicit $election election without an automatic comparison", ({ election, deduction, reduction, charity, qbi, tax }) => {
    const input = parseInput({ ...reitCashReturn("23100"), deductionElection: election });
    const result = calculatePublicFederalTax(input);

    expect(result.deductionUsed).toBe(election);
    expect(result.deductionAmount.toFixed()).toBe(deduction);
    expect(result.itemizedDeductionReduction?.toFixed()).toBe(reduction);
    expect(result.nonitemizerCharitableDeduction?.toFixed()).toBe(charity);
    expect(result.form8995A?.qbiDeduction.toFixed()).toBe(qbi);
    expect(result.totalTax.toFixed()).toBe(tax);
    expect(result.allLines.some(line => line.line === "automatic-comparison")).toBe(false);
  });

  it("keeps a return with dated Form 2210 withholding outside the comparison", () => {
    const input = parseInput({ ...reitCashReturn("23100"), form2210: { ...form2210, withholdingMethod: "actual-dates", withholdingPayments: [] } });
    const result = calculatePublicFederalTax(input);

    expect(result.deductionUsed).toBe("itemized");
    expect(result.form2210?.withholdingMethod).toBe("actual-dates");
    expect(result.allLines.some(line => line.line === "automatic-comparison")).toBe(false);
  });

  it("keeps current excess charitable gifts outside the comparison", () => {
    const result = calculatePublicFederalTax(parseInput(reitCashReturn("650000")));

    expect(result.deductionUsed).toBe("itemized");
    expect(result.carryforwards.charitableContributions.gt(0)).toBe(true);
    expect(result.allLines.some(line => line.line === "automatic-comparison")).toBe(false);
  });
});
