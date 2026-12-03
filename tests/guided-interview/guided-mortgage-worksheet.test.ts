// Spec: spec/federal/guided-mortgage-worksheet.yaml
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";
import { calculateHomeMortgageInterest } from "@/engine/forms/home-mortgage-interest";
import { calculateFederalTax } from "@/engine/federal";
import { calculateScheduleA } from "@/engine/schedules/schedule-a";
import { Form1098Schema, TaxYearInputSchema } from "@/models/inputs";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { buildGuidedMortgageInputs, distinctMortgageLoansConfirmation, emptyMortgageWorksheet } from "@/lib/guided-mortgage-worksheet";
import { computeDeductionComparison, emptyDeductionData, emptyMortgageEntry, loadGuidedFlowState, saveGuidedFlowState, setInterviewTaxYear, updateSectionData, validateSection, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { completeMortgageSource, completeMortgageWorksheet, completeW2Entry, startCompleteInterview, survivingSpouseChild, survivingSpouseFacts } from "./complete-facts";

function facts() {
  return { ...emptyDeductionData, method: "itemized" as const, mortgageInterest: "40000.10",
    mortgageWorksheet: { sourceTaxYear: "2025", sourceReference: "Actual annual debt records", allHomeDebtIncluded: true, priorYearInterestRecoveriesPresent: false, sourceFactsConfirmed: true },
    mortgageEntries: [{ ...completeMortgageSource, sourceTaxYear: "2025", mortgageInterest: "40000.10", outstandingPrincipal: "900000", maximumBalanceDuringYear: "1000000", balanceMethod: "highest_balance" as const, balanceSourceReference: "Actual annual balance history",
      interestPaidByReturnAmount: "30000.10", interestPaidByOthers: "10000", interestDeductedElsewhere: "0", sameYearInterestRefund: "0", nonqualifiedInterest: "0", pointsPaidByReturnAmount: "0", pointsPaidByOthers: "0", pointsNotInterest: "0" }] };
}

function reopen(state: GuidedFlowState): GuidedFlowState {
  const values = new Map<string, string>();
  const storage = { get length() { return values.size; }, clear: () => values.clear(), key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } } satisfies Storage;
  const target = { storageKey: "mortgage-transfer" };
  expect(saveGuidedFlowState(storage, target, state)).toBe(true);
  const reopened = loadGuidedFlowState(storage, target);
  if (!reopened) throw new Error("Expected a reopened mortgage worksheet.");
  return reopened;
}

const unreportedOriginal = {
  lender: "Actual lender", accountReference: "Loan 2020-01", homeAddress: "100 Main Street",
  originationDate: "2020-03-01", recordsThroughDate: "2026-03-31", sourceReference: "Loan and paid-interest records",
  balanceSourceReference: "Actual balance history", maximumBalance: "100000", actualInterestPaid: "4000.20",
  noForm1098Confirmed: true, ordinaryDebtConfirmed: true, ordinaryPaymentsConfirmed: true, sourceFactsConfirmed: true,
};

describe("actual guided mortgage interest without Form 1098", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 2, 31, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("projects actual 2026 unreported interest to Schedule A line 8b without a Form 1098", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
    const drafts = [unreportedOriginal, { ...unreportedOriginal, maximumBalance: "1000000", actualInterestPaid: "12000" }];
    for (const [index, unreportedMortgage] of drafts.entries()) {
      const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage };
      const reopened = reopen(updateSectionData(state, "deductions", deductions));
      expect(reopened.sectionData.deductions?.unreportedMortgage).toEqual(unreportedMortgage);
      expect(validateSection(reopened, "deductions").status).toBe("complete");
      const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
      expect(input.form1098).toEqual([]);
      expect(input.mortgageInterestWorksheet?.loans[0]).toMatchObject({ lenderName: "Actual lender", loanAccountReference: "Loan 2020-01",
        interestPaid: new Decimal(unreportedMortgage.actualInterestPaid).toFixed(), balance: { method: "highest_balance", amount: unreportedMortgage.maximumBalance } });
      expect(input.mortgageInterestWorksheet?.loans[0]?.form1098SourceId).toBeUndefined();
      const scheduleA = calculateScheduleA(input, new Decimal(100000), "single", FEDERAL_2026_CONSTANTS);
      expect(scheduleA.lines.find(line => line.form === "Sched A" && line.line === "8b")?.value.toFixed()).toBe(index === 0 ? "4000" : "9000");
      expect(computeDeductionComparison("single", deductions, 2026).itemizedTotal).toBe(index === 0 ? "4000" : "9000");
    }
  });

  it("holds unsupported or conflicting 2026 unreported mortgage originals", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
    const data = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage: unreportedOriginal };
    const diagnosed = (change: Partial<typeof unreportedOriginal>) => buildGuidedMortgageInputs({ ...data, unreportedMortgage: { ...unreportedOriginal, ...change } }, 2026, "single");
    expect(() => diagnosed({ lender: " " })).toThrow(/actual lender/i);
    expect(() => diagnosed({ noForm1098Confirmed: false })).toThrow(/no Form 1098/i);
    expect(() => diagnosed({ ordinaryDebtConfirmed: false })).toThrow(/ordinary debt/i);
    expect(() => diagnosed({ ordinaryPaymentsConfirmed: false })).toThrow(/payment scope/i);
    expect(() => diagnosed({ actualInterestPaid: "" })).toThrow(/interest/i);
    expect(() => diagnosed({ maximumBalance: "0" })).toThrow(/balance/i);
    expect(() => diagnosed({ recordsThroughDate: "2025-12-31" })).toThrow(/cutoff/i);
    expect(() => diagnosed({ originationDate: "2018-03-31" })).toThrow(/origination/i);
    expect(buildGuidedMortgageInputs({ ...data, mortgageEntries: [emptyMortgageEntry, { ...emptyMortgageEntry, mortgageAcquisitionDate: "" }],
      mortgageWorksheet: emptyMortgageWorksheet }, 2026, "single").mortgageInterestWorksheet?.loans).toHaveLength(1);
    for (const conflicting of [
      { mortgageEntries: [completeMortgageSource] }, { mortgageEntries: [{ ...emptyMortgageEntry, mortgageAcquisitionDate: null }] },
      { mortgageEntries: [{ ...emptyMortgageEntry, lender: "Saved lender" }] }, { mortgageInterest: "4000.20", mortgageEntries: [] },
      { mortgageInterest: "0" }, { mortgageWorksheet: completeMortgageWorksheet },
    ]) {
      const conflicted = { ...data, ...conflicting };
      expect(() => buildGuidedMortgageInputs(conflicted, 2026, "single")).toThrow(/separate.*records/i);
      const reopened = reopen(updateSectionData(state, "deductions", conflicted));
      expect(validateSection(reopened, "deductions").fieldErrors?.mortgageWorksheet).toMatch(/separate.*records/i);
      expect(buildTaxInputFromGuidedData(reopened)).toBeNull();
    }
    expect(() => buildGuidedMortgageInputs(data, 2025, "single")).toThrow(/2026/i);
    const entered = updateSectionData(state, "deductions", data);
    const switched = setInterviewTaxYear(entered, 2025);
    expect(switched.sectionData.deductions?.unreportedMortgage).toMatchObject({ sourceFactsConfirmed: null, actualInterestPaid: "4000.20" });
    const personal = state.sectionData["personal-info"];
    if (!personal) throw new Error("Expected the synthetic taxpayer");
    const changed = updateSectionData(entered, "personal-info", { ...personal, ssn: "888-55-4321" });
    expect(changed.sectionData.deductions?.unreportedMortgage).toMatchObject({ sourceFactsConfirmed: null, actualInterestPaid: "4000.20" });
  });

  it("limits documented joint unreported interest and preserves the reviewed loan after reopen", () => {
    const state = startCompleteInterview({ filingStatus: "mfj", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
    const unreportedMortgage = { ...unreportedOriginal, jointBorrowersConfirmed: true, maximumBalance: "1,000,000", actualInterestPaid: "48,000" };
    const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage };
    const reopened = reopen(updateSectionData(state, "deductions", deductions));

    expect(reopened.sectionData.deductions?.unreportedMortgage).toEqual(unreportedMortgage);
    expect(validateSection(reopened, "deductions").status).toBe("complete");
    const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
    expect(input.form1098).toEqual([]);
    expect(input.mortgageInterestWorksheet?.loans).toMatchObject([{
      accountHolder: "joint", interestPaid: "48000", balance: { method: "highest_balance", amount: "1000000" },
    }]);
    const scheduleA = calculateScheduleA(input, new Decimal(100000), "married_filing_jointly", FEDERAL_2026_CONSTANTS);
    expect(scheduleA.lines.find(line => line.form === "Sched A" && line.line === "8b")?.value.toFixed()).toBe("36000");
    expect(computeDeductionComparison("mfj", deductions, 2026)).toEqual({
      standardAmount: 32200, itemizedTotal: "36000", recommendation: "itemized", savings: "3800",
    });

    const edited = updateSectionData(reopened, "deductions", {
      ...deductions, unreportedMortgage: { ...unreportedMortgage, actualInterestPaid: "48001" },
    });
    expect(edited.sectionData.deductions?.unreportedMortgage?.sourceFactsConfirmed).toBeNull();
    expect(buildTaxInputFromGuidedData(edited)).toBeNull();
  });

  it("holds unreported mortgage loan facts for the wrong filing scope", () => {
    const state = startCompleteInterview({ filingStatus: "mfj", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
    for (const jointBorrowersConfirmed of [undefined, null, false]) {
      const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage: { ...unreportedOriginal, jointBorrowersConfirmed } };
      const reopened = reopen(updateSectionData(state, "deductions", deductions));
      expect(validateSection(reopened, "deductions").fieldErrors?.mortgageWorksheet).toMatch(/both spouses.*only borrowers/i);
      expect(buildTaxInputFromGuidedData(reopened)).toBeNull();
    }
    const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage: { ...unreportedOriginal, jointBorrowersConfirmed: true } };
    expect(() => buildGuidedMortgageInputs(deductions, 2026, "single")).toThrow(/sole borrower/i);
    expect(() => buildGuidedMortgageInputs(deductions, 2026, "mfs")).toThrow(/sole borrower/i);
    expect(() => buildGuidedMortgageInputs(deductions, 2025, "mfj")).toThrow(/2026/i);
  });

  it("uses each supported sole borrower filing status for unreported interest", () => {
    for (const [filingStatus, federalStatus, expected, base] of [
      ["hoh", "head_of_household", "36000", 24150],
      ["qss", "qualifying_surviving_spouse", "36000", 32200],
      ["mfs", "married_filing_separately", "18000", 16100],
    ] as const) {
      let state = startCompleteInterview({ filingStatus, incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
      const personal = state.sectionData["personal-info"];
      if (filingStatus === "qss" && personal) {
        state = updateSectionData(state, "personal-info", {
          ...personal, dependentCount: "1", dependents: [survivingSpouseChild], qualifyingSurvivingSpouse: survivingSpouseFacts,
        });
      }
      const unreportedMortgage = {
        ...unreportedOriginal, maximumBalance: "1,000,000", actualInterestPaid: "48,000",
        ...(filingStatus === "mfs" ? { separateFundsConfirmed: true } : {}),
      };
      const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage };
      const reopened = reopen(updateSectionData(state, "deductions", deductions));
      expect(validateSection(reopened, "deductions").status).toBe("complete");
      const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
      expect(input.taxpayer.filingStatus).toBe(federalStatus);
      expect(input.form1098).toEqual([]);
      expect(input.mortgageInterestWorksheet?.loans).toMatchObject([{ accountHolder: "primary", interestPaid: "48000" }]);
      const scheduleA = calculateScheduleA(input, new Decimal(100000), federalStatus, FEDERAL_2026_CONSTANTS);
      expect(scheduleA.lines.find(line => line.form === "Sched A" && line.line === "8b")?.value.toFixed()).toBe(expected);
      expect(computeDeductionComparison(filingStatus, deductions, 2026)).toMatchObject({
        standardAmount: base, itemizedTotal: expected, recommendation: "itemized",
      });
    }
  });

  it("requires actual separate funds and no community allocation on a separate return", () => {
    const state = startCompleteInterview({ filingStatus: "mfs", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, 2026);
    for (const separateFundsConfirmed of [undefined, null, false]) {
      const deductions = { ...emptyDeductionData, method: "itemized" as const, unreportedMortgage: { ...unreportedOriginal, separateFundsConfirmed } };
      const reopened = reopen(updateSectionData(state, "deductions", deductions));
      expect(validateSection(reopened, "deductions").fieldErrors?.mortgageWorksheet).toMatch(/separate funds.*community-property/i);
      expect(buildTaxInputFromGuidedData(reopened)).toBeNull();
    }
  });
  it("checks the actual 2026 mortgage cutoff before and after year-end", () => {
    const from = (recordsThroughDate: string) => buildGuidedMortgageInputs({ ...emptyDeductionData, method: "itemized",
      unreportedMortgage: { ...unreportedOriginal, recordsThroughDate },
    }, 2026, "single");
    expect(from("2026-03-31").mortgageInterestWorksheet?.loans).toHaveLength(1);
    expect(() => from("2026-04-01")).toThrow(/cutoff.*before today/i);
    vi.setSystemTime(new Date(2027, 0, 1, 12));
    expect(() => from("2026-12-30")).toThrow(/complete year.*December 31/i);
    expect(from("2026-12-31").mortgageInterestWorksheet?.loans).toHaveLength(1);
  });
});

describe("actual guided mortgage worksheet", () => {
  it("ignores reopened blank legacy mortgage rows on standard-deduction returns", () => {
    for (const year of [2025, 2026] as const) {
      const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null }, year);
      state.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, sourceTaxYear: String(year), wages: "35000.13" }] };

      for (const row of [emptyMortgageEntry, { ...emptyMortgageEntry, mortgageAcquisitionDate: "" }]) {
        state.sectionData.deductions = { ...emptyDeductionData, method: "standard", mortgageEntries: [row] };
        const reopened = reopen(state);
        expect(reopened.sectionData.deductions?.mortgageEntries).toEqual([row]);
        expect(validateSection(reopened, "deductions").status).toBe("complete");
        expect(buildTaxInputFromGuidedData(reopened)).toMatchObject({
          deductionElection: "standard", w2s: [{ wages: "35000.13" }], form1098: [],
        });
      }

      for (const row of [{ ...emptyMortgageEntry, mortgageAcquisitionDate: null }, { ...emptyMortgageEntry, outstandingPrincipal: "0" }]) {
        state.sectionData.deductions = { ...emptyDeductionData, method: "standard", mortgageEntries: [row] };
        const reopened = reopen(state);
        expect(reopened.sectionData.deductions?.mortgageEntries).toEqual([row]);
        expect(validateSection(reopened, "deductions").fieldErrors?.mortgageWorksheet).toMatch(/earlier-year interest refund/);
        expect(buildTaxInputFromGuidedData(reopened)).toBeNull();
      }
    }
  });

  it("holds a 2026 same-account copy when only lender spacing differs", () => {
    const first = { ...completeMortgageSource, lender: "Synthetic First Bank", accountReference: "loan 123", mortgageAcquisitionDate: null,
      mortgageInterest: "100.10", interestPaidByReturnAmount: "100.10" };
    const copy = { ...first, lender: "Synthetic  First Bank" };
    function returnWithStatements(year: 2025 | 2026, rows: (typeof first)[], total: string) {
      const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }, year);
      const mortgageEntries = rows.map(entry => ({ ...entry, sourceTaxYear: String(year) }));
      const root = { ...completeMortgageWorksheet, sourceTaxYear: String(year), distinctMortgageLoansSourceReference: "Synthetic original loan records" };
      const mortgageWorksheet = { ...root, distinctMortgageLoansConfirmation: distinctMortgageLoansConfirmation(root, mortgageEntries) };
      return reopen(updateSectionData(state, "deductions", {
        ...emptyDeductionData, method: "itemized", mortgageEntries, mortgageInterest: total, mortgageWorksheet,
      }));
    }

    const duplicate = returnWithStatements(2026, [first, copy], "200.20");
    expect(buildTaxInputFromGuidedData(duplicate)).toBeNull();
    expect(validateSection(duplicate, "deductions").fieldErrors?.mortgageWorksheet).toMatch(/duplicate mortgage statements/i);
    expect(duplicate.sectionData.deductions?.mortgageEntries?.map(entry => [entry.lender, entry.mortgageInterest]))
      .toEqual([[first.lender, "100.10"], [copy.lender, "100.10"]]);

    const separate = { ...copy, accountReference: "loan 456" };
    for (const year of [2025, 2026] as const) {
      const original = buildTaxInputFromGuidedData(returnWithStatements(year, [first], "100.10"));
      expect(original?.form1098?.[0]).toMatchObject({ lender: first.lender, mortgageInterestReceived: "100.1", outstandingMortgagePrincipal: "250000" });
      const valid = buildTaxInputFromGuidedData(returnWithStatements(year, [first, separate], "200.20"));
      expect(valid?.form1098?.map(entry => [entry.lender, entry.loanAccountReference, entry.mortgageInterestReceived]))
        .toEqual([[first.lender, first.accountReference, "100.1"], [separate.lender, separate.accountReference, "100.1"]]);
    }
  });

  it("holds two statements for the same transferred mortgage after reopening", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: ["bought-home"], stateCode: null });
    state.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, wages: "100000", federalWithheld: "10000", socialSecurityWages: "100000", socialSecurityWithheld: "6200", medicareWages: "100000", medicareWithheld: "1450" }] };
    const original = { ...completeMortgageSource, lender: "First lender", accountReference: "4800", originationDate: "2020-02-20", mortgageAcquisitionDate: null,
      mortgageInterest: "12000", interestPaidByReturnAmount: "12000", outstandingPrincipal: "480000", maximumBalanceDuringYear: "480000" };
    const transferred = { ...original, lender: "Successor lender", accountReference: "4760", outstandingPrincipal: "476000", mortgageAcquisitionDate: "2025-07-01" };
    const deductions = { ...facts(), mortgageInterest: "24000", mortgageEntries: [original, transferred] };
    state.sectionData.deductions = deductions;
    const reopened = reopen(state);
    expect(reopened.sectionData.deductions?.mortgageEntries).toMatchObject([original, transferred]);
    expect(() => buildGuidedMortgageInputs(reopened.sectionData.deductions, 2025, "single")).toThrow(/transfer.*balance.*interest/i);
    expect(buildTaxInputFromGuidedData(reopened)).toBeNull();
    const currentYear = { ...deductions, mortgageWorksheet: { ...deductions.mortgageWorksheet, sourceTaxYear: "2026" }, mortgageEntries: [
      { ...original, sourceTaxYear: "2026" }, { ...transferred, sourceTaxYear: "2026", mortgageAcquisitionDate: "2026-07-01" },
    ] };
    expect(() => buildGuidedMortgageInputs(currentYear, 2026, "single")).toThrow(/transfer.*balance.*interest/i);
    const currentReopened = reopen({ ...state, taxYear: 2026, sectionData: { ...state.sectionData, deductions: currentYear } });
    expect(validateSection(currentReopened, "deductions")).toMatchObject({ status: "partial", fieldErrors: { mortgageWorksheet: expect.stringMatching(/transfer/i) } });
    expect(buildTaxInputFromGuidedData(currentReopened)).toBeNull();
  });

  it("holds a supplied Box 11 at the canonical worksheet boundary", () => {
    const source = buildGuidedMortgageInputs(facts(), 2025, "single");
    const original = source.form1098[0];
    if (!original) throw new Error("Expected an original Form 1098.");
    const acquired = { ...original, mortgageAcquisitionDate: "2025-07-01" };
    expect(() => calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...source, form1098: [acquired], form1099Misc: [] })).toThrow(/transfer.*balance.*interest/i);
    expect(Form1098Schema.parse(acquired)).toHaveProperty("mortgageAcquisitionDate", "2025-07-01");
  });

  it("preserves actual distinct mortgage statements and their explicit blank Box 11", () => {
    const original = { ...completeMortgageSource, mortgageAcquisitionDate: null };
    const second = { ...original, lender: "Actual second lender", accountReference: "second loan", outstandingPrincipal: "0" };
    const entries = [original, second];
    const root = { ...facts().mortgageWorksheet, distinctMortgageLoansSourceReference: "Two separate signed loan notes and annual ledgers" };
    const data = { ...facts(), mortgageInterest: "200", mortgageEntries: entries, mortgageWorksheet: {
      ...root, distinctMortgageLoansConfirmation: distinctMortgageLoansConfirmation(root, entries),
    } };
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null });
    state.sectionData.deductions = data;
    const reopened = reopen(state);
    const source = buildGuidedMortgageInputs(reopened.sectionData.deductions, 2025, "single");
    expect(source.form1098.map(form => [form.lender, form.mortgageOriginationDate, form.outstandingMortgagePrincipal, form.mortgageAcquisitionDate]))
      .toEqual([[original.lender, original.originationDate, "250000", null], [second.lender, second.originationDate, "0", null]]);
    const expected = calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...source, form1099Misc: [] });
    expect(expected.mortgageInterest.toFixed()).toBe("200");
    const confirmedSingle = buildGuidedMortgageInputs({ ...data, mortgageInterest: "100", mortgageEntries: [original] }, 2025, "single");
    expect(confirmedSingle.form1098[0]).toHaveProperty("mortgageAcquisitionDate", null);
    const legacySingle = buildGuidedMortgageInputs(facts(), 2025, "single");
    expect(legacySingle.form1098[0]).not.toHaveProperty("mortgageAcquisitionDate");
    for (const edited of [[original, { ...second, accountReference: "edited" }], [original, { ...second, mortgageAcquisitionDate: undefined }],
      [...entries, { ...second, accountReference: "third loan" }], [{ ...second, accountReference: "replacement loan" }, original]]) {
      expect(() => buildGuidedMortgageInputs({ ...data, mortgageEntries: edited }, 2025, "single")).toThrow(/confirm.*separate loans/i);
    }
    const editedInterestAndBalance = { ...second, mortgageInterest: "1000", interestPaidByReturnAmount: "1000", maximumBalanceDuringYear: "600000" };
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageInterest: "1100", mortgageEntries: [original, editedInterestAndBalance] }, 2025, "single")).toThrow(/confirm.*separate loans/i);
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageWorksheet: { ...data.mortgageWorksheet, sourceReference: "Different annual balance history" } }, 2025, "single")).toThrow(/confirm.*separate loans/i);
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageWorksheet: { ...root, distinctMortgageLoansConfirmation: null } }, 2025, "single")).toThrow(/confirm.*separate loans/i);
    const owner = reopened.sectionData["personal-info"];
    if (!owner) throw new Error("Expected the reopened taxpayer information.");
    const ownerChanged = updateSectionData(reopened, "personal-info", { ...owner, ssn: "333-44-5555" });
    expect(ownerChanged.sectionData.deductions?.mortgageWorksheet?.distinctMortgageLoansConfirmation).toBeUndefined();
  });

  it("preserves actual mortgage sources and rejects unknown or conflicting payment shares", () => {
    const data = facts(); const source = buildGuidedMortgageInputs(data, 2025, "single");
    expect(source.form1098[0]).toMatchObject({ taxYear: 2025, mortgageInterestReceived: "40000.1", outstandingMortgagePrincipal: "900000", sourceFactsComplete: true });
    expect(source.mortgageInterestWorksheet?.loans[0]).toMatchObject({ interestPaid: "30000.1", interestPaidByOthers: "10000", sameYearInterestRefund: "0" });
    for (const change of [{ interestPaidByOthers: "" }, { interestPaidByReturnAmount: "30000" }, { interestDeductedElsewhere: "-1" }, { pointsPaidByOthers: "1" }, { balanceMethod: "" }]) {
      expect(() => buildGuidedMortgageInputs({ ...data, mortgageEntries: [{ ...data.mortgageEntries[0]!, ...change }] }, 2025, "single")).toThrow();
    }
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageWorksheet: undefined }, 2025, "single")).toThrow(/worksheet|complete|source/i);
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageInterest: "40000" }, 2025, "single")).toThrow(/reconcile|total/i);
    const huge = { ...data, mortgageInterest: "9007199254740993.01", mortgageEntries: [{ ...data.mortgageEntries[0]!, mortgageInterest: "9007199254740993.01", interestPaidByReturnAmount: "9007199254740993.01", interestPaidByOthers: "0" }] };
    expect(buildGuidedMortgageInputs(huge, 2025, "single").mortgageInterestWorksheet?.loans[0]?.interestPaid).toBe("9007199254740993.01");
  });
  it("applies the canonical debt limit to actual highest balances and lender averages", () => {
    const data = facts(); const source = buildGuidedMortgageInputs(data, 2025, "single");
    const result = calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...source, form1099Misc: [] });
    expect(result.deductionRatio.toString()).toBe("0.75"); expect(result.mortgageInterest.toString()).toBe("22500");
    const average = buildGuidedMortgageInputs({ ...data, mortgageEntries: [{ ...data.mortgageEntries[0]!, balanceMethod: "lender_average", lenderAverageBalance: "600000" }] }, 2025, "single");
    expect(calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...average, form1099Misc: [] }).mortgageInterest.toString()).toBe("30000");
    for (const change of [{ sourceTaxYear: "2026" }, { allHomeDebtIncluded: null }, { priorYearInterestRecoveriesPresent: null }, { priorYearInterestRecoveriesPresent: true }, { sourceFactsConfirmed: false }]) {
      expect(() => buildGuidedMortgageInputs({ ...data, mortgageWorksheet: { ...data.mortgageWorksheet, ...change } }, 2025, "single")).toThrow();
    }
  });
  it("requires actual points timing and binding contract facts without guessing", () => {
    const data = facts(); const entry = { ...data.mortgageEntries[0]!, originationDate: "2025-03-01", pointsPaid: "2000", pointsPaidByReturnAmount: "2000", pointsPaidDate: "2025-03-02", pointsUse: "purchase" as const, pointsMethod: "current_year" as const,
      pointsOnMainHome: true, pointsEstablishedPractice: true, pointsWithinUsualAmount: true, pointsCashMethod: true, pointsNotServiceFees: true, pointsOwnFundsSufficient: true, pointsPurchaseMainHome: true, pointsPercentageOfPrincipal: true, pointsOnSettlementStatement: true, pointsFullDeductionElected: true };
    expect(buildGuidedMortgageInputs({ ...data, mortgageEntries: [entry] }, 2025, "single").mortgageInterestWorksheet?.loans[0]?.points).toMatchObject({ method: "current_year", paidDate: "2025-03-02", buyBuildOrImproveMainHome: "purchase" });
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageEntries: [{ ...entry, pointsPaidDate: "" }] }, 2025, "single")).toThrow(/date|payment/i);
    const transition = { ...data.mortgageEntries[0]!, originationDate: "2017-12-16" };
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageEntries: [transition] }, 2025, "single")).toThrow(/contract/i);
    const source = buildGuidedMortgageInputs({ ...data, mortgageEntries: [{ ...transition, bindingContractApplies: true, bindingContractSignedDate: "2017-12-14", bindingContractRequiredClosingDate: "2017-12-31", bindingContractPurchaseDate: "2018-03-31" }] }, 2025, "single");
    expect(calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...source, form1099Misc: [] }).deductionRatio.toString()).toBe("1");
  });
  it("uses the actual source worksheet in the full return and retains seller-paid buyer points", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: ["bought-home"], stateCode: null });
    state.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, wages: "100000", federalWithheld: "10000", socialSecurityWages: "100000", socialSecurityWithheld: "6200", medicareWages: "100000", medicareWithheld: "1450" }] };
    state.sectionData.deductions = facts();
    const input = buildTaxInputFromGuidedData(state); expect(input?.mortgageInterestWorksheet?.sourceFactsConfirmed).toBe(true);
    const result = calculateFederalTax(TaxYearInputSchema.parse(input));
    expect(result.itemizedDeductions.toString()).toBe("22500"); expect(result.taxableIncome.toString()).toBe("77500");
    const sellerPoints = { ...facts(), mortgageEntries: [{ ...facts().mortgageEntries[0]!, originationDate: "2025-03-01", pointsPaid: "2000", pointsPaidByReturnAmount: "2000", pointsPaidByOthers: "0", pointsPaidDate: "2025-03-01", pointsUse: "purchase" as const, pointsMethod: "current_year" as const,
      pointsOnMainHome: true, pointsEstablishedPractice: true, pointsWithinUsualAmount: true, pointsCashMethod: true, pointsNotServiceFees: true, pointsOwnFundsSufficient: true, pointsPurchaseMainHome: true, pointsPercentageOfPrincipal: true, pointsOnSettlementStatement: true, pointsFullDeductionElected: true }] };
    const source = buildGuidedMortgageInputs(sellerPoints, 2025, "single");
    expect(calculateHomeMortgageInterest({ taxpayer: { taxYear: 2025, filingStatus: "single" }, ...source, form1099Misc: [] }).deductiblePoints.toString()).toBe("1500");
    const changed = updateSectionData(state, "personal-info", { ...state.sectionData["personal-info"]!, ssn: "333-44-5555" });
    expect(changed.sectionData.deductions?.mortgageWorksheet?.sourceFactsConfirmed).toBeNull();
  });
  it("retains known prior-year recovery requirements after changing the deduction election", () => {
    const data = { ...facts(), method: "standard" as const, mortgageEntries: [{ ...facts().mortgageEntries[0]!, refundOfOverpaidInterest: "100" }] };
    expect(() => buildGuidedMortgageInputs(data, 2025, "single")).toThrow(/recovery|refund/i);
    expect(() => buildGuidedMortgageInputs({ ...facts(), method: "standard", mortgageWorksheet: { ...facts().mortgageWorksheet, priorYearInterestRecoveriesPresent: true } }, 2025, "single")).toThrow(/recovery|refund/i);
    expect(() => buildGuidedMortgageInputs({ ...data, mortgageEntries: [{ ...data.mortgageEntries[0]!, refundOfOverpaidInterest: "" }] }, 2025, "single")).toThrow(/unknown|refund/i);
  });
});
