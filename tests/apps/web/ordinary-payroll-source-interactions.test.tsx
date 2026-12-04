// @vitest-environment jsdom
// Specs: ordinary-w2-employer-hsa, ordinary-w2-qualified-overtime, ordinary-w2-saver-credit,
// ordinary-w2-employer-pension and ordinary-w2-traditional-ira in spec/federal/.
import React, { act, useState } from "react";
import { afterEach, assert, expect, it } from "vitest";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { emptyAdjustmentData, parseGuidedFlowState, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { completeDividendEntry, completeHsaSources, completeInterestSource, completeRetirementSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalQualifiedDividendReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { mountGuidedPanel } from "./guided-panel-dom";

let panel: Awaited<ReturnType<typeof mountGuidedPanel>>;
afterEach(async () => { if (panel) await panel.dispose(); });

async function openSources(initial: GuidedFlowState) {
  const workspace = createWorkspaceRecord("private-payroll-interview");
  let latest = initial;
  function Interview() {
    const [state, setState] = useState(initial);
    return <FederalOrdinaryPaperSourceDetails state={state} workspace={workspace} onStateChange={next => {
      latest = next;
      setState(next);
    }} />;
  }
  panel = await mountGuidedPanel(<Interview />);
  if (!initial.federalOrdinaryPaperDraft) await panel.click(initial.taxYear === 2026
    ? "Add federal estimate details" : "Add federal paper return details");
  return () => parseGuidedFlowState(JSON.stringify(latest))?.federalOrdinaryPaperDraft;
}

async function answer(prefix: string, value: string) {
  const matches = [...panel.container.querySelectorAll(".guided-field-label")]
    .map(label => label.textContent ?? "").filter(label => label.startsWith(prefix));
  expect(matches).toHaveLength(1);
  const [label] = matches;
  assert.isString(label);
  await panel.change(label, value);
}

function firstW2(state: GuidedFlowState) {
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.isDefined(w2);
  return w2;
}

it("preserves the selected 2025 IRS billing option and clears it when the taxpayer changes treatment", async () => {
  const saved = await openSources(ordinaryW2Interview(2025));
  await answer("Estimated tax penalty treatment", "prior");
  expect(saved()?.withholdingReview?.priorZeroTax?.year).toBe(2024);
  await answer("Estimated tax penalty treatment", "irs-bill");
  expect(saved()?.withholdingReview).toEqual({ requestIrsPenaltyBill: true });
  expect(panel.container.textContent).toContain("The IRS may bill you separately");
  await answer("Estimated tax penalty treatment", "withholding");
  expect(saved()?.withholdingReview?.requestIrsPenaltyBill).toBeUndefined();
});

it.each(["2026", "plan", "minimum tax"])("does not offer the IRS billing option for %s", async cohort => {
  const state = ordinaryW2Interview(cohort === "2026" ? 2026 : 2025);
  if (cohort === "plan") firstW2(state).box12CodeD = "1000";
  if (cohort === "minimum tax") firstW2(state).wages = "350000";
  await openSources(state);
  expect(panel.container.querySelector('option[value="irs-bill"]')).toBeNull();
});

it("keeps a personal HSA deposit separate from Code W and withdraws both confirmations on a receipt edit", async () => {
  const state = ordinaryW2Interview(2025);
  state.segmentation.lifeEvents = ["hsa-contributions"];
  firstW2(state).box12CodeW = "900.35";
  state.sectionData.adjustments = { ...emptyAdjustmentData, hsaAccounts: [{
    ...completeHsaSources, employerW2Contributions: "900.35", contributionsMade: "1000.25",
    contributionTaxYear: "2025", priorYearSourceTaxYear: "2024",
  }] };
  const saved = await openSources(state);
  await answer("Custodian deposit receipt reference", "Annual deposit 417");
  await answer("Beneficiary SSN", "111-22-3333");
  await answer("Tax year designated", "2025");
  await answer("Date the custodian received", "2026-03-02");
  await answer("After-tax personal deposit amount", "1000.25");
  await answer("This receipt records my full personal", "true");
  await answer("I checked my W-2, personal deposit", "true");
  expect(saved()).toMatchObject({ hsaReturnConfirmed: true, personalHsaDeposit: {
    reference: "Annual deposit 417", ssn: "111-22-3333", year: "2025", date: "2026-03-02",
    amount: "1000.25", afterTaxCashConfirmed: true,
  } });
  await answer("After-tax personal deposit amount", "1000.26");
  expect(saved()).toMatchObject({ hsaReturnConfirmed: null, personalHsaDeposit: {
    amount: "1000.26", afterTaxCashConfirmed: null,
  } });
});

it.each([2025, 2026] as const)("uses the applicable %i employer original for qualified overtime", async year => {
  const state = ordinaryW2Interview(year);
  state.segmentation.lifeEvents = ["additional-deductions"];
  const w2 = firstW2(state);
  if (year === 2026) w2.box12CodeTT = "1000.37";
  state.sectionData["additional-deductions"] = { schedule1A: { ...emptySchedule1AData, sourceTaxYear: String(year),
    overtime: [{ owner: "primary", compensationSourceId: "formW2:0", qualifiedPremium: "1000.37", compensationExcludedFromWages: "0",
      requiredByFlsa: true, reportingSourceReference: "Employer payroll reconciliation" }] } };
  const saved = await openSources(state);
  if (year === 2026) {
    expect(panel.container.textContent).toContain("request Form W-2c from your employer");
    for (const field of ["Payroll statement tax year", "Date of the employer’s premium statement",
      "Employer EIN for the premium", "Employee SSN for the premium", "FLSA premium shown"]) {
      expect(panel.container.textContent).not.toContain(field);
    }
    const checkedOriginal = "I checked my original, uncorrected 2026 W-2.";
    await answer(checkedOriginal, "true");
    await answer("Are this W-2 and qualified overtime", "true");
    expect(saved()?.overtimePayroll).toEqual({ sourceTaxYear: "2026", uncorrectedCodeTTMatchesActualPaid: true,
      noOtherItemsExceptOvertimeConfirmed: true });
    await answer(checkedOriginal, "false");
    expect(saved()?.overtimePayroll?.uncorrectedCodeTTMatchesActualPaid).toBe(false);
    return;
  }
  expect(panel.container.textContent).toContain("separate accounting");
  await answer("Payroll statement tax year", String(year));
  await answer("Date of the employer’s premium statement", year + "-11-30");
  await answer("Employer EIN for the premium", w2.employerEin);
  await answer("Employee SSN for the premium", "111-22-3333");
  await answer("FLSA premium shown", "1000.37");
  await answer("Did the employer separately identify", "true");
  await answer("Are this W-2 and qualified overtime", "false");
  expect(saved()?.overtimePayroll).toEqual({ sourceTaxYear: String(year), statementDate: year + "-11-30",
    employerEin: w2.employerEin, employeeSsn: "111-22-3333", qualifiedPremium: "1000.37",
    employerItemizedPremiumConfirmed: true, noOtherItemsExceptOvertimeConfirmed: false });
});

it("keeps Saver’s Credit distribution-period evidence explicit and clears it when withdrawn", async () => {
  const state = ordinaryW2Interview(2025);
  firstW2(state).box12CodeD = "1000";
  const saved = await openSources(state);
  await answer("Records used to verify contributions", "Plan and IRA statements through April 14");
  await answer("First date covered", "2023-01-01");
  await answer("Last date covered", "2026-04-14");
  await answer("Do your records confirm you were a full-time", "true");
  await answer("Was this W-2 deferral", "true");
  await answer("Do your records confirm no foreign", "true");
  await answer("Did you check the entire period", "false");
  await answer("Is April 15", "true");
  expect(saved()?.saverCredit).toEqual({ sourceReference: "Plan and IRA statements through April 14",
    distributionRecordsFrom: "2023-01-01", distributionRecordsThrough: "2026-04-14", notFullTimeStudentConfirmed: true,
    noOtherRetirementOrAbleContributionsConfirmed: true, noAgiRestorationsConfirmed: true,
    noCountableRecentDistributionsConfirmed: false, ordinaryUnextendedDueDateConfirmed: true });
  await panel.click("Clear credit details");
  expect(saved()?.saverCredit).toBeUndefined();
  expect(panel.control("First date covered by the distribution records").value).toBe("");
});

it.each([false, true])("keeps distinct 1099-R dates and source attestations for an IRA indicator of %s", async ira => {
  const state = ordinaryW2Interview(2025);
  state.segmentation.incomeTypes = ["w2-wages", "retirement"];
  state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource, isIraSepSimple: ira }] };
  // A filer correcting the IRA indicator may have already answered for the previous kind of account.
  state.federalOrdinaryPaperDraft = { ...ordinaryW2PaperFacts(2025), pension: ira
    ? { firstPaymentDate: "2025-01-01", lastPaymentDate: "2025-10-01", ownPeriodicEmployerPensionConfirmed: true,
      noAfterTaxInvestmentOrRolloverConfirmed: true }
    : { distributionDate: "2025-06-30", ownTraditionalIraConfirmed: true, zeroBasisAndNoOtherTransactionsConfirmed: true } };
  const saved = await openSources(state);
  await answer("Recipient name on Form 1099-R", "Jordan A Example");
  await answer("Last four digits of the", "3333");
  await answer(ira ? "IRA statement or payment" : "Pension statement or payment", "Payer ledger 4490");
  if (ira) {
    await answer("Date of the IRA distribution", "2025-08-15");
    await answer("I received one cash distribution", "true");
    await answer("My records show zero after-tax basis", "false");
  } else {
    await answer("First pension payment date", "2025-01-31");
    await answer("Last pension payment date", "2025-10-31");
    await answer("These were regular periodic payments", "true");
    await answer("My payments are fully taxable", "false");
  }
  await answer("I checked all boxes on the original", "true");
  const attachment = [...panel.container.querySelectorAll("label")].find(label => label.textContent?.startsWith(ira ? "IRA Copy B attachment" : "Pension Copy B attachment"))?.querySelector("select");
  assert.instanceOf(attachment, HTMLSelectElement);
  await act(async () => {
    attachment.value = "separate-paper";
    attachment.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(saved()?.pension).toEqual({ recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Payer ledger 4490",
    copyBDelivery: "separate-paper", otherBoxesAndItemsConfirmed: true, ...(ira
      ? { distributionDate: "2025-08-15", ownTraditionalIraConfirmed: true, zeroBasisAndNoOtherTransactionsConfirmed: false }
      : { firstPaymentDate: "2025-01-31", lastPaymentDate: "2025-10-31", ownPeriodicEmployerPensionConfirmed: true, noAfterTaxInvestmentOrRolloverConfirmed: false }) });
});


// Spec: federal/form-1040-ordinary-bank-interest, line 2b, Schedule B Part I.
it("can replace one of two bank statements with a dividend statement and confirm the revised originals", async () => {
  const state = ordinaryW2Interview(2025);
  state.segmentation.incomeTypes.push("investments");
  const first = { ...completeInterestSource, accountReference: "Savings 2987", interestIncome: "250" };
  const second = { ...first, payer: "Second Bank", payerTin: "34-6543211", accountReference: "Checking 4392" };
  const investments = { interestEntries: [first, second], dividendEntries: [] as typeof completeDividendEntry[], brokerageEntries: [] };
  state.sectionData["income-investments"] = investments;
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), ordinaryReturnConfirmed: null, noScheduleBTriggersConfirmed: true,
    bankStatementReference: "First savings statement", secondBankStatementReference: "Second checking statement", twoBankStatementsConfirmed: true,
  });
  investments.dividendEntries.push({ ...completeDividendEntry, accountReference: "Shares 9746", payerTin: "83-1234999",
    ordinaryDividends: "50", qualifiedDividends: "0" });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...state.federalOrdinaryPaperDraft!, dividendStatementReference: "Annual fund statement", combinedInvestmentReturnConfirmed: true,
  })).toThrow();
  investments.interestEntries.pop();
  expect(prepareGuidedFederalQualifiedDividendReturn(state)).toBeNull();
  const saved = await openSources(state);
  await panel.change("Reference for your original Form 1099-DIV", "Annual fund statement");
  await answer("I matched the recipient, payer and amounts on both original statements", "true");
  await panel.click("Confirm federal paper sources");
  const current = saved();
  expect(current?.confirmation, panel.container.querySelector("[role=alert]")?.textContent ?? "current sources").toBeTruthy();
  const reopened = parseGuidedFlowState(JSON.stringify({ ...state, federalOrdinaryPaperDraft: current }));
  assert.isNotNull(reopened);
  const result = prepareGuidedFederalQualifiedDividendReturn(reopened);
  expect(result?.sources.bankInterest?.interestIncome).toBe("250");
  expect(result?.sources.dividend.ordinaryDividends).toBe("50");
});
