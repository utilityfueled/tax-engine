import {confirmFictionalInvestmentStateSources} from "../fixtures/pa-ordinary-brokerage-sources";
import { assertPAGuidedPaymentBoundary } from "../fixtures/assert-pa-guided-payment-boundary";
// Spec: spec/federal/guided-input.yaml, investment-source-records
import { describe, expect, it } from "vitest";
import { buildBrokerageInputs, buildDividendInputs, buildGuidedFactAnswers, buildGuidedSyntheticDocuments, buildInterestInputs, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { investmentFactErrors } from "@/lib/guided-investment-facts";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { completeBrokerageSource, completeDividendSource, completeInterestSource, completeTransactionSource, startCompleteInterview } from "./complete-facts";
import { emptyStateReturnData, validateSection } from "@/lib/guided-interview-flow";

function interview() { return startCompleteInterview({ filingStatus: "single", incomeTypes: ["investments"], lifeEvents: [], stateCode: null }); }

describe("guided investment source records", () => {
  // Spec: spec/federal/schedule-d.yaml#13-distribution-originals.
  it("holds combined special gains above the original dividend distribution", () => {
    const state = interview();
    const entry = { ...completeDividendSource, capitalGainDistributions: "1000",
      section1250Gain: "400", collectiblesGain: "600" };
    state.sectionData["income-investments"] = { interestEntries: [], brokerageEntries: [], dividendEntries: [entry] };
    expect(investmentFactErrors(state.sectionData["income-investments"], "single", 2025)["dividend-0-capitalGainDistributions"])
      .toBeUndefined();
    entry.collectiblesGain = "600.01";
    expect(investmentFactErrors(state.sectionData["income-investments"], "single", 2025)["dividend-0-capitalGainDistributions"])
      .toMatch(/Boxes 2b, 2c and 2d/);
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
    entry.capitalGainDistributions = entry.section1250Gain = "10000000000000000000";
    entry.collectiblesGain = "0.01";
    expect(investmentFactErrors(state.sectionData["income-investments"], "single", 2025)["dividend-0-capitalGainDistributions"])
      .toMatch(/Boxes 2b, 2c and 2d/);
  });
  // Spec: spec/federal/guided-input.yaml, investment-statement-reconciliation
  it("holds repeated interest and dividend statements before calculating", () => {
    const state = interview();
    const interest = { ...completeInterestSource, payerTin: "123-45-6789", accountReference: "Account-A", interestIncome: "800.25" };
    const dividend = { ...completeDividendSource, payerTin: "12-3456789", accountReference: "Account-A", ordinaryDividends: "900.25" };
    const data = { interestEntries: [interest], dividendEntries: [dividend], brokerageEntries: [] };
    state.sectionData["income-investments"] = data;
    expect(buildTaxInputFromGuidedData(state)?.form1099Int[0]?.interestIncome).toBe("800.25");
    expect(buildTaxInputFromGuidedData(state)?.form1099Div[0]?.ordinaryDividends).toBe("900.25");

    data.interestEntries.push({ ...interest, payerTin: "123456789", accountReference: " Account-A " });
    data.dividendEntries.push({ ...dividend, ordinaryDividends: "900.76" });
    const savedFacts = structuredClone(data);
    expect(validateSection(state, "income-investments").fieldErrors).toMatchObject({
      "interest-1-accountReference": expect.stringContaining("same account"),
      "dividend-1-accountReference": expect.stringContaining("same account"),
    });
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
    expect(computeGuidedPreview(state)).toBeNull();
    expect(data).toEqual(savedFacts);
  });

  it("keeps separate form kinds, account references, payers and joint-return owners separate", () => {
    const shared = { payerTin: "12-3456789", accountReference: "Account-A" };
    const interest = { ...completeInterestSource, ...shared, interestIncome: "800.25" };
    const data = {
      interestEntries: [interest,
        { ...interest, accountReference: "account-A" },
        { ...interest, payerTin: "98-7654321" },
        { ...interest, accountHolder: "spouse" as const }],
      dividendEntries: [{ ...completeDividendSource, ...shared }],
      brokerageEntries: [],
    };
    const errors = investmentFactErrors(data, "mfj", 2025);
    expect(Object.keys(errors).filter(key => key.endsWith("-accountReference"))).toEqual([]);
  });

  it.each([
    { accountReference: "" }, { accountReference: "4321" }, { accountReference: "****4321" },
    { accountReference: "XX-4321" }, { accountReference: "••••4321" },
    { accountReference: "X-X-X-4321" }, { accountReference: "XXXX-12-34" },
    { payerTin: "" }, { payerTin: "XX-XXX6789" }, { payerTin: "00-0000000" },
  ])("treats a missing or partial statement identity as unknown: %j", partial => {
    const state = interview();
    const entry = { ...completeInterestSource, accountReference: "Account-A", interestIncome: "800.25", ...partial };
    state.sectionData["income-investments"] = { interestEntries: [entry, { ...entry }], dividendEntries: [], brokerageEntries: [] };
    expect(buildTaxInputFromGuidedData(state)?.form1099Int).toHaveLength(2);
  });

  it("preserves explicit zero records and actual investment amounts without invented payers", () => {
    expect(buildInterestInputs([completeInterestSource])).toEqual([expect.objectContaining({ payer: "Actual bank", interestIncome: "0", earlyWithdrawalPenalty: "0", taxExemptInterest: "0", federalWithheld: "0" })]);
    expect(buildDividendInputs([completeDividendSource])).toEqual([expect.objectContaining({ payer: "Actual fund", ordinaryDividends: "0", section1250Gain: "0", exemptInterestDividends: "0" })]);
    expect(buildBrokerageInputs([completeBrokerageSource])[0].transactions).toHaveLength(1);
    expect(buildInterestInputs([{ ...completeInterestSource, payer: "", interestIncome: "9007199254740993.01", federalWithheld: "" }])[0]).toMatchObject({ payer: "", interestIncome: "9007199254740993.01", federalWithheld: undefined });
  });
  it("requires actual owners and every source amount before calculating a started record", () => {
    const state = interview();
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, interestIncome: "12.34" }], dividendEntries: [], brokerageEntries: [] };
    expect(buildTaxInputFromGuidedData(state)).not.toBeNull();
    for (const field of ["payer", "accountHolder", "federalWithheld", "earlyWithdrawalPenalty", "usSavingsBondInterest", "foreignTaxPaid", "taxExemptInterest", "stateTaxReporting"] as const) {
      state.sectionData["income-investments"].interestEntries = [{ ...completeInterestSource, interestIncome: "12.34", [field]: "" }];
      expect(buildTaxInputFromGuidedData(state), field).toBeNull();
    }
  });
  it("blocks unconfirmed old sale classifications and impossible source dates", () => {
    const state = interview();
    state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [], brokerageEntries: [{ ...completeBrokerageSource, transactions: [{ ...completeTransactionSource, proceeds: "1", costBasis: "2" }] }] };
    expect(buildTaxInputFromGuidedData(state)?.form1099B[0].transactions[0]).toMatchObject({ proceeds: "1", costBasis: "2", basisReportedToIRS: false, digitalAsset: false });
    for (const update of [{ sourceClassificationConfirmed: undefined }, { basisReportedToIRS: null }, { digitalAsset: null }, { dateSold: "2025-02-30" }, { dateSold: "2026-02-03" }, { dateAcquired: "2025-03-01" }, { holdingPeriod: "" }]) {
      state.sectionData["income-investments"].brokerageEntries = [{ ...completeBrokerageSource, transactions: [{ ...completeTransactionSource, ...update }] }];
      expect(buildTaxInputFromGuidedData(state), JSON.stringify(update)).toBeNull();
    }
  });
  it("retains but blocks unsupported source amounts rather than discarding them", () => {
    const state = interview();
    for (const field of ["privateActivityBondInterest", "marketDiscount", "bondPremium", "treasuryBondPremium", "taxExemptBondPremium"] as const) {
      state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, [field]: "0.01" }], dividendEntries: [], brokerageEntries: [] };
      expect(buildTaxInputFromGuidedData(state), field).toBeNull();
    }
    state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [{ ...completeDividendSource, nondividendDistributions: "0.01" }], brokerageEntries: [] };
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
    // An unbound original still cannot claim positive withholding.
    state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [], brokerageEntries: [{ ...completeBrokerageSource, sourceId: undefined, federalWithheld: "0.01" }] };
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
    // Existing reviewed actual brokerage method accepts this same exact cent only
    // with the actual synthetic original ID/year; do not restore a blanket TODO.
    state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [], brokerageEntries: [{ ...completeBrokerageSource, federalWithheld: "0.01" }] };
    expect(buildTaxInputFromGuidedData(state)?.form1099B[0]?.federalWithheld).toBe("0.01");
    expect(buildTaxInputFromGuidedData(state)?.form1099B).toHaveLength(1);
  });
  it("preserves source-state withholding once and requires reconciliation of duplicate additional records", () => {
    const state = interview();
    if (!state.sectionData.deductions) throw new Error("Fixture actual deduction sources missing");
    state.sectionData.deductions.nonW2IncomeTaxesDeductedElsewhere = "0";
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, interestIncome: "100", stateTaxReporting: "single", state: "NY", stateWithheld: "0.01" }], dividendEntries: [], brokerageEntries: [] };
    expect(buildTaxInputFromGuidedData(state)?.form1099Int[0]).toMatchObject({ state: "NY", stateWithheld: "0.01" });
    state.sectionData["state-return"] = { ...emptyStateReturnData, additionalStateWithholdingEntries: [{ payer: "Actual bank", documentType: "1099-INT", state: "NY", taxYear: "2025", amount: "0.01" }] };
    expect(Object.values(investmentFactErrors(state.sectionData["income-investments"], "single", 2025, state.sectionData["state-return"])).join(" ")).toMatch(/already|duplicate|twice/i);
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
    state.sectionData["state-return"] = undefined;
    state.sectionData["income-investments"].interestEntries[0].stateTaxReporting = "none";
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
  });
  it("preserves actual wash-sale adjustments while rejecting contradictory or missing source classifications", () => {
    const state = interview();
    state.sectionData["income-investments"] = { interestEntries: [], dividendEntries: [], brokerageEntries: [{ ...completeBrokerageSource, transactions: [{ ...completeTransactionSource, proceeds: "600", costBasis: "1000", washSale: true, washSaleDisallowed: "300" }] }] };
    expect(buildTaxInputFromGuidedData(state)?.form1099B[0].transactions[0]).toMatchObject({ proceeds: "600", costBasis: "1000", washSale: true, washSaleDisallowed: "300", adjustments: "0" });
    state.sectionData["income-investments"].brokerageEntries[0].transactions[0].washSale = false;
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
  });
  it("keeps zero and incomplete source records visible without inventing ledger totals", () => {
    const state = interview();
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, interestIncome: "0.10", usSavingsBondInterest: "0.20" }], dividendEntries: [completeDividendSource], brokerageEntries: [completeBrokerageSource] };
    expect(buildGuidedFactAnswers(state)).toContainEqual({ factId: "taxable-interest", answerText: "Taxable interest entered: $0.30." });
    expect(buildGuidedFactAnswers(state)).toContainEqual({ factId: "ordinary-dividends", answerText: "Ordinary dividends entered: $0." });
    expect(buildGuidedSyntheticDocuments(state)).toHaveLength(3);
    state.sectionData["income-investments"].interestEntries[0].interestIncome = "incomplete";
    expect(buildGuidedFactAnswers(state)).toContainEqual({ factId: "taxable-interest", answerText: "Interest source records entered; some taxable amounts still need review." });
    expect(buildGuidedSyntheticDocuments(state).find(document => document.kind === "1099-int")?.coverage).toBe("partially-supported");
  });
  it("credits only matching source-state investment withholding with exact cents", () => {
    const state = interview();
    if (!state.sectionData.deductions) throw new Error("Fixture actual deduction sources missing");
    state.sectionData.deductions.nonW2IncomeTaxesDeductedElsewhere = "0";
    state.segmentation.stateCode = "PA";
    state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, stateTaxReporting: "single", state: "PA", stateWithheld: "0.10" }], dividendEntries: [{ ...completeDividendSource, stateTaxReporting: "single", state: "PA", stateWithheld: "0.20" }], brokerageEntries: [{ ...completeBrokerageSource, stateTaxReporting: "single", state: "NY", stateWithheld: "400" }] };
    // New independently stated fictional PA/NY records supplement the unchanged originals.
    confirmFictionalInvestmentStateSources(state, "NY");
    assertPAGuidedPaymentBoundary(state, "0.3", "0");
    expect(computeGuidedPreview(state)?.state?.stateWithholding).toBe("0");
    state.sectionData["income-investments"].brokerageEntries[0].state = "PA";
    expect(computeGuidedPreview(state)?.state).toBeNull();
    confirmFictionalInvestmentStateSources(state, "PA");
    assertPAGuidedPaymentBoundary(state, "400.3", "400");
    expect(computeGuidedPreview(state)?.state?.stateWithholding).toBe("400");
  });
});
