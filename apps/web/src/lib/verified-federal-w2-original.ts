import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedFlowState, W2EntryData } from "./guided-interview-flow";
import { combineGivenNameWithMiddleInitial } from "./guided-taxpayer-identity";
import { isStartedW2 } from "./guided-w2-facts";
import { assertGuidedHsaCopyB } from "./guided-employer-hsa-original";
import type { inspectFederalW2PaperOriginal } from "./uploaded-document-detection";

type PrintedCopyB = NonNullable<Awaited<ReturnType<typeof inspectFederalW2PaperOriginal>>>;
type Employee = { givenName: string; lastName: string; ssn: string };
const canonicalName = (name: string) => name.trim().normalize("NFKC").replace(/\s+/gu, " ").toUpperCase();

export function checkOrdinaryEmployeeStatus(actual: Pick<PrintedCopyB, "statutoryEmployee">) {
  if (actual.statutoryEmployee !== false) {
    throw new Error("Check the statutory employee box in Box 13 of your W-2. A statutory employee reports those wages on Schedule C.");
  }
}

export function checkWageOnlyAllocatedTips(actual: Pick<PrintedCopyB, "allocatedTips">) {
  if (actual.allocatedTips === null) throw new Error("Check the allocated tips in Box 8 on your original W-2 Copy B.");
  if (!parseGuidedCurrency(actual.allocatedTips).isZero()) {
    throw new Error("Review the allocated tips in Box 8 with your tip records to determine what to report on Form 4137.");
  }
}

function matchesReportedAmount(reported: string | null, entered: string | undefined) {
  return reported !== null && typeof entered === "string" && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(entered.trim())
    && parseGuidedCurrency(reported).eq(parseGuidedCurrency(entered));
}

export function checkDependentCareBenefits(actual: Pick<PrintedCopyB, "dependentCareBenefits">, expected: string) {
  if (!matchesReportedAmount(actual.dependentCareBenefits, expected)) {
    throw new Error("Match dependent care benefits in Box 10 of the employee’s W-2 to the records for Form 2441 Part III.");
  }
}

export function checkW2PayrollTaxes(actual: PrintedCopyB, entered: W2EntryData) {
  for (const [field, box, label] of [
    ["socialSecurityWages", 3, "Social Security wages"], ["socialSecurityWithheld", 4, "Social Security tax withheld"],
    ["medicareWages", 5, "Medicare wages and tips"], ["medicareWithheld", 6, "Medicare tax withheld"],
  ] as const) {
    if (!matchesReportedAmount(actual[field], entered[field])) {
      throw new Error(`Match Box ${box} (${label}) on the original W-2 Copy B to the amount in W-2 Income.`);
    }
  }
}

export function matchesFederalW2Original(
  actual: PrintedCopyB,
  year: GuidedFlowState["taxYear"],
  employee: Employee,
  payroll: Pick<W2EntryData, "employerEin" | "wages" | "federalWithheld">,
) {
  return actual.year === year
    && actual.employerEin === payroll.employerEin.replaceAll("-", "")
    && actual.employeeSsn === employee.ssn.replaceAll("-", "")
    && actual.lastName === canonicalName(employee.lastName)
    && actual.firstNameAndInitial === canonicalName(employee.givenName)
    && parseGuidedCurrency(actual.wages).eq(parseGuidedCurrency(payroll.wages))
    && parseGuidedCurrency(actual.federalWithholding).eq(parseGuidedCurrency(payroll.federalWithheld));
}

const additionalFormForCode = new Map([
  ["A", "Report uncollected Social Security or RRTA tax on Schedule 2."],
  ["B", "Report uncollected Medicare tax on Schedule 2."],
  ["M", "Report uncollected Social Security or RRTA tax on Schedule 2."],
  ["N", "Report uncollected Medicare tax on Schedule 2."],
  ["K", "Report the excise tax on excess golden parachute payments on Schedule 2."],
  ["Z", "Calculate the additional tax on nonqualified deferred compensation for Schedule 2."],
  ["T", "Determine the taxable and excludable employer adoption benefits on Form 8839."],
]);

export function checkPrintedPayrollCodes(actual: PrintedCopyB, payroll: W2EntryData) {
  for (const entry of actual.box12Entries ?? []) {
    const required = additionalFormForCode.get(entry.code);
    if (required && parseGuidedCurrency(entry.amount).gt(0)) {
      throw new Error(`Box 12 Code ${entry.code} requires an additional form. ${required}`);
    }
  }
  for (const code of ["D", "E", "F", "G", "H", "S", "AA", "BB", "EE", "TT", "TP", "P", "Q"] as const) {
    const entries = actual.box12Entries?.filter(entry => entry.code === code);
    const entered = parseGuidedCurrency(payroll[`box12Code${code}`]);
    const printed = parseGuidedCurrency(entries?.[0]?.amount);
    if (!entries || entries.length > 1 || !printed.eq(entered) || ((code === "TT" || code === "TP") && actual.year === 2025 && !printed.isZero())) {
      throw new Error(`Check Box 12 Code ${code} on the original W-2 Copy B against the amount in W-2 Income.`);
    }
  }
}

/** Re-read the bytes in this workspace; earlier saved confirmations may have checked only wages and withholding. */
export async function readSingleW2CopyB(
  state: GuidedFlowState, cacheWorkspaceId: string, documentId: string, confirmedDigest?: string,
) {
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  const file = await getCachedWorkspaceDocumentFile(cacheWorkspaceId, documentId);
  if (!file) return null;
  if (confirmedDigest && bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) !== confirmedDigest) {
    throw new Error("The confirmed W-2 Copy B has changed.");
  }
  const { inspectFederalW2PaperOriginal } = await import("./uploaded-document-detection");
  const actual = await inspectFederalW2PaperOriginal(file);
  const person = state.sectionData["personal-info"];
  const payroll = state.sectionData["income-w2"]?.entries.filter(isStartedW2);
  if (!actual || !person || payroll?.length !== 1 || !matchesFederalW2Original(actual, state.taxYear, {
    givenName: combineGivenNameWithMiddleInitial(person.firstName, person.middleName),
    lastName: person.lastName ?? "", ssn: person.ssn ?? "",
  }, payroll[0])) {
    throw new Error("Check the employer EIN, employee name and SSN, and Boxes 1 and 2 on the original W-2 Copy B. Reconfirm the correct PDF or use the separate paper copy.");
  }
  checkOrdinaryEmployeeStatus(actual);
  checkWageOnlyAllocatedTips(actual);
  checkDependentCareBenefits(actual, "0");
  assertGuidedHsaCopyB(state, actual);
  checkPrintedPayrollCodes(actual, payroll[0]);
  checkW2PayrollTaxes(actual, payroll[0]);
  return file;
}
