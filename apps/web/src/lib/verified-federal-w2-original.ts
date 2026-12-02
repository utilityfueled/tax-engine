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
  assertGuidedHsaCopyB(state, actual);
  return file;
}
