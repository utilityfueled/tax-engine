// @vitest-environment jsdom
// Spec: spec/federal/guided-direct-qualified-dividend-2026.yaml.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SectionInvestmentIncome } from "@/components/guided-interview/section-investment-income";
import { buildDividendInputs, buildGuidedSyntheticDocuments, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState, setInterviewTaxYear, updateSectionData, validateSection, type DividendEntryData } from "@/lib/guided-interview-flow";
import { completeDividendSource, startCompleteInterview } from "./complete-facts";

const statement = {
  ...completeDividendSource,
  sourceTaxYear: "2026", accountHolder: "primary" as const, accountReference: "Broker account Alpha",
  originalStatementReference: "Broker statement 25-A", ordinaryDividends: "345.67", qualifiedDividends: "123.45",
};
const qualification = {
  sourceTaxYear: "2026", sourceAsOfDate: "2026-07-01", statementReference: "Broker statement 25-A",
  accountHolder: "primary" as const, accountReference: "Broker account Alpha",
  issuerName: "Synthetic corporation", securityIdentifier: "SYNTHETIC-ALPHA",
  lotReference: "Purchase confirmation A", paymentReference: "Dividend entry A", positionReference: "Position report A",
  relatedPaymentReference: "Account activity A", originalBox1bAmount: "123.45",
  acquiredOn: "2026-04-01", exDividendOn: "2026-06-01", paidOn: "2026-06-20", heldThrough: "2026-07-01",
  positionEnded: false, sourceFactsConfirmed: true, singleDomesticCommonStockLotConfirmed: true,
  entireBox1bAllocatedConfirmed: true, noDiminishedRiskConfirmed: true, relatedPaymentObligation: false, relatedPaymentAmount: "0.00",
};
const complete = { ...statement, directQualifiedDividendFacts2026: qualification };

function household(entry: DividendEntryData, taxYear = 2026) {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["investments"], lifeEvents: [], stateCode: null });
  state.taxYear = taxYear;
  if (taxYear === 2026) state.sectionData.review = { qof2026Disclosure: false };
  const data = { interestEntries: [], dividendEntries: [entry], brokerageEntries: [] };
  state.sectionData["income-investments"] = data;
  return { state, data };
}

beforeEach(() => vi.setSystemTime(new Date(2026, 10, 26, 12)));
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it("holds incomplete or mismatched records and preserves the reported amount and exact evidence", () => {
  for (const entry of [statement, { ...complete, originalStatementReference: "Other original" },
    { ...complete, accountReference: "Other account" },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, accountHolder: "spouse" as const } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, sourceTaxYear: "2025" } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, originalBox1bAmount: "123.44" } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, originalBox1bAmount: "1,23.45" } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, relatedPaymentObligation: undefined } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, relatedPaymentAmount: "" } },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, noDiminishedRiskConfirmed: false } },
  ]) {
    const { state } = household(entry);
    expect(validateSection(state, "income-investments").fieldErrors).toHaveProperty("dividend-0-directQualifiedDividendFacts2026");
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
  }
  const related = { ...complete, directQualifiedDividendFacts2026: { ...qualification, relatedPaymentObligation: true, relatedPaymentAmount: "0.01" } };
  const { state } = household(related);
  expect(validateSection(state, "income-investments").status).toBe("complete");
  expect(buildTaxInputFromGuidedData(state)?.form1099Div[0]).toMatchObject({
    ordinaryDividends: "345.67", qualifiedDividends: "123.45", originalStatementReference: statement.originalStatementReference,
    directQualifiedDividendFacts2026: { ...related.directQualifiedDividendFacts2026, sourceTaxYear: 2026 },
  });
});

it("saves the confirmation and its withdrawal through normal interview updates", () => {
  const { sourceTaxYear, statementReference, accountReference, accountHolder, ...answers } = qualification;
  const entry = { ...statement, directQualifiedDividendFacts2026: { ...answers, sourceFactsConfirmed: null } };
  const { state, data } = household(entry);
  expect(validateSection(state, "income-investments").status).not.toBe("complete");
  const confirmed = updateSectionData(state, "income-investments", { ...data, dividendEntries: [{ ...entry,
    directQualifiedDividendFacts2026: { ...answers, sourceTaxYear, statementReference, accountReference, accountHolder, sourceFactsConfirmed: true },
  }] });
  expect(validateSection(confirmed, "income-investments").status).toBe("complete");
  const withdrawn = updateSectionData(confirmed, "income-investments", { ...data, dividendEntries: [{ ...complete,
    directQualifiedDividendFacts2026: { ...qualification, sourceFactsConfirmed: false },
  }] });
  expect(withdrawn.sectionData["income-investments"]?.dividendEntries?.[0]?.directQualifiedDividendFacts2026?.sourceFactsConfirmed).toBe(false);
  expect(validateSection(withdrawn, "income-investments").status).not.toBe("complete");
});

it("retains confirmed records on reopening and revokes them when their source changes", () => {
  const { state, data } = household(complete);
  saveGuidedFlowState(localStorage, "box-1b", state);
  const reopened = loadGuidedFlowState(localStorage, "box-1b");
  if (!reopened) throw new Error("Reopen saved Box 1b interview.");
  expect(reopened.sectionData["income-investments"]?.dividendEntries[0]?.directQualifiedDividendFacts2026).toEqual(qualification);
  expect(buildTaxInputFromGuidedData(reopened)?.form1099Div[0]?.directQualifiedDividendFacts2026).toMatchObject({ positionEnded: false, relatedPaymentObligation: false, relatedPaymentAmount: "0.00" });
  for (const entry of [{ ...complete, payer: "Another brokerage" }, { ...complete, originalStatementReference: "Another original" },
    { ...complete, accountReference: "Another account" }, { ...complete, accountHolder: "spouse" as const },
    { ...complete, qualifiedDividends: "123.46" }, { ...complete, sourceTaxYear: "2025" },
    { ...complete, directQualifiedDividendFacts2026: { ...qualification, lotReference: "Replacement lot" } },
  ]) {
    const updated = updateSectionData(reopened, "income-investments", { ...data, dividendEntries: [entry] });
    expect(updated.sectionData["income-investments"]?.dividendEntries[0]?.directQualifiedDividendFacts2026?.sourceFactsConfirmed).toBeNull();
    expect(buildTaxInputFromGuidedData(updated)).toBeNull();
  }
  const ownerChanged = updateSectionData(reopened, "personal-info", { ...reopened.sectionData["personal-info"], ssn: "100-20-3000" });
  for (const changed of [ownerChanged, setInterviewTaxYear(reopened, 2025)]) {
    expect(changed.sectionData["income-investments"]?.dividendEntries[0]?.directQualifiedDividendFacts2026?.sourceFactsConfirmed).toBeNull();
  }
});

it("asks for the 2026 positive Box 1b records and preserves blank, zero and legacy amounts", () => {
  const render = (entry: DividendEntryData, taxYear: number) => renderToStaticMarkup(createElement(SectionInvestmentIncome, {
    taxYear, dividendEntries: [entry], interestEntries: [], brokerageEntries: [],
    onDividendEntriesChange: () => {}, onInterestEntriesChange: () => {}, onBrokerageEntriesChange: () => {},
  }));
  const legend = "2026 Box 1b dividend qualification";
  expect(render(statement, 2026)).toContain(legend);
  expect(render(complete, 2025)).not.toContain(legend);
  for (const qualifiedDividends of ["", "0.00"]) {
    const entry = { ...statement, originalStatementReference: undefined, qualifiedDividends };
    expect(render(entry, 2026)).not.toContain(legend);
    expect(validateSection(household(entry).state, "income-investments").status).toBe("complete");
    expect(buildDividendInputs([entry], 2026)?.[0]?.qualifiedDividends).toBe(qualifiedDividends || undefined);
  }
  const legacy = { ...complete, sourceTaxYear: "2025" };
  const original = buildTaxInputFromGuidedData(household(legacy, 2025).state)?.form1099Div[0];
  expect(original?.qualifiedDividends).toBe("123.45");
  expect(original?.directQualifiedDividendFacts2026).toBeUndefined();
});

it("requires the actual spouse for a spouse-owned Box 1b statement", () => {
  const spouseEntry = { ...complete, accountHolder: "spouse" as const,
    directQualifiedDividendFacts2026: { ...qualification, accountHolder: "spouse" as const } };
  const { state } = household(spouseEntry);
  expect(validateSection(state, "income-investments").status).not.toBe("complete");
  state.segmentation.filingStatus = "mfj";
  expect(validateSection(state, "income-investments").status).toBe("complete");
  expect(buildGuidedSyntheticDocuments(state).find(doc => doc.id === "guided:1099-div")?.coverage).toBe("supported");
  state.sectionData["personal-info"] = { ...state.sectionData["personal-info"], spouse: undefined };
  expect(validateSection(state, "income-investments").fieldErrors).toHaveProperty("dividend-0-directQualifiedDividendFacts2026");
});
