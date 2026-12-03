import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateTwoOrdinaryW2Form1040, digestTwoOrdinaryW2Form1040Sources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedBankInterestPaperFacts } from "./guided-bank-interest-paper";
import { DomesticScheduleBAnswersSchema, OrdinaryBankInterestSchema, exceedsScheduleBIncomeThreshold } from "@/models/ordinary-bank-interest";
import { d } from "@/utils/decimal";
import { ordinaryPlanPayrollFields } from "@/engine/forms/ordinary-w2-traditional-401k";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { collectTwoEmployerOriginal, federalOrdinaryW2CopyBDocuments,
  type GuidedFederalOrdinaryPaperDraft, type GuidedW2OriginalDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { canConfirmJointEmployeePlans } from "./guided-traditional-401k-paper";
import { expectedGuidedDaycareBox10 } from "./guided-daycare-employee-benefits";
import { guidedSourceValuesSnapshot } from "./guided-source-confirmation";
import { checkOrdinaryEmployeeStatus, checkDependentCareBenefits, checkPrintedPayrollCodes, checkW2PayrollTaxes, checkWageOnlyAllocatedTips, matchesFederalW2Original } from "./verified-federal-w2-original";
import { isStartedW2 } from "./guided-w2-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export function hasTwoEmployerPaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && ((state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages") || hasGuidedBankInterestPaperFacts(state))
    && state.segmentation.lifeEvents.length === 0 && state.sectionData["income-w2"]?.entries.filter(isStartedW2).length === 2;
}

function inputs(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  if (!hasTwoEmployerPaperFacts(state) || !draft.secondW2) throw new Error("Review both W-2 originals before confirming.");
  const first = collectTwoEmployerOriginal(state, draft, 0);
  const second = collectTwoEmployerOriginal(state, { ...draft, ...draft.secondW2,
    paperStatutoryEmployee: draft.secondW2.paperStatutoryEmployee, attachment: draft.secondW2.attachment }, 1);
  const originalW2s = [first.paper.originalW2, second.paper.originalW2] as const;
  if (originalW2s[0].copyBDelivery === "uploaded-original" && originalW2s[1].copyBDelivery === "uploaded-original"
    && (originalW2s[0].copyBDocumentId === originalW2s[1].copyBDocumentId ||
      originalW2s[0].copyBDocumentSha256 === originalW2s[1].copyBDocumentSha256)) throw new Error("Select a distinct original for each employer.");
  const { originalW2: _first, ...identity } = first.paper;
  const { w2, ...commonSources } = first.sources;
  const bankInterest = first.paper.bankInterest && OrdinaryBankInterestSchema.parse(first.paper.bankInterest);
  if (first.paper.secondBankInterest || (bankInterest && draft.traditional401k)) {
    throw new Error("Reconcile any additional bank statement or workplace plan before preparing this two-employer return.");
  }
  const scheduleBPartThree = bankInterest && exceedsScheduleBIncomeThreshold(bankInterest.interestIncome)
    ? DomesticScheduleBAnswersSchema.parse(state.sectionData.review?.scheduleBPartThreeByYear?.[first.paper.taxYear]) : undefined;
  const sources = { ...commonSources, ...(bankInterest ? {bankInterest} : {}), ...(scheduleBPartThree ? {scheduleBPartThree} : {}), w2s: [w2, second.sources.w2] as const };
  const { originalW2, onlyOrdinaryWagesAndWithholdingConfirmed: _single, ...common } = first.workpaper;
  const plan = first.paper.traditional401k ?? second.paper.traditional401k;
  if (draft.traditional401k && !plan) throw new Error("Match the annual employer plan record to the W-2 showing the contribution.");
  const scope = bankInterest ? { bank: {
    onlyTwoWagesAndDomesticInterestConfirmed: true as const, noOtherScheduleBTriggersConfirmed: true as const,
    originalInterest: { sourceReference: draft.bankStatementReference?.trim(), taxpayerSsn: first.paper.ssn, record: bankInterest },
  } } : { onlyTwoOrdinaryW2sAndWithholdingConfirmed: true as const };
  const workpaper = { ...common, ...scope,
    ...(plan ? { traditional401k: plan } : {}),
    canonicalInputSha256: digestTwoOrdinaryW2Form1040Sources(sources), originalW2s: [originalW2, second.workpaper.originalW2] as const };
  return { sources, workpaper, paper: { ...identity, originalW2s } };
}

function binding(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft, current: ReturnType<typeof inputs>) {
  const { confirmation: _previous, ...facts } = draft;
  const { "state-return": _state, ...federalSections } = state.sectionData;
  return bytesToHex(sha256(new TextEncoder().encode(guidedSourceValuesSnapshot({ facts, current, federalSections }))));
}

export function confirmTwoEmployerPaperDraft(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  const current = inputs(state, draft);
  calculateTwoOrdinaryW2Form1040(current.sources, current.workpaper, currentLocalCivilDate());
  return { ...draft, confirmation: binding(state, draft, current) };
}

export function prepareGuidedTwoEmployerPaperReturn(state: GuidedFlowState) {
  const draft = state.federalOrdinaryPaperDraft;
  if (!draft?.confirmation || !hasTwoEmployerPaperFacts(state)) return null;
  try {
    const current = inputs(state, draft);
    return binding(state, draft, current) === draft.confirmation ? current : null;
  } catch {
    return null;
  }
}

export function workspaceMatchesTwoW2Originals(workspace: ReturnWorkspaceRecord, paper: { taxYear: number; originalW2s: ReadonlyArray<ReturnType<typeof inputs>["paper"]["originalW2s"][number]> }) {
  if (workspace.returnSummary.targetTaxYear !== paper.taxYear) return false;
  const selected = paper.originalW2s.flatMap(original => original.copyBDelivery === "uploaded-original" ? [original.copyBDocumentId] : []);
  const actual = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc));
  const eligible = federalOrdinaryW2CopyBDocuments(workspace, paper.taxYear);
  return actual.length === selected.length && selected.every(id => eligible.some(doc => doc.id === id));
}

type EmployeeOnCopyB = Pick<GuidedW2OriginalDraft, "employeeFirstName" | "employeeMiddleInitial" | "employeeLastName" | "employeeSsn">;

async function verifyHouseholdOriginal(file: File, state: GuidedFlowState, original: EmployeeOnCopyB, index: number) {
  const { inspectFederalW2PaperOriginal } = await import("./uploaded-document-detection");
  const actual = await inspectFederalW2PaperOriginal(file);
  const entry = state.sectionData["income-w2"]?.entries.filter(isStartedW2)[index];
  if (!actual || !entry || !matchesFederalW2Original(actual, state.taxYear, {
    givenName: [original.employeeFirstName, original.employeeMiddleInitial].filter(Boolean).join(" "),
    lastName: original.employeeLastName, ssn: original.employeeSsn,
  }, entry)) {
    throw new Error("Check the employer EIN, employee name and SSN, and Boxes 1 and 2 on this Copy B. If the PDF cannot be read, confirm the paper original separately.");
  }
  const expectedBenefits = state.segmentation.filingStatus === "hoh" && index === 0 ? expectedGuidedDaycareBox10(state) : "0";
  checkOrdinaryEmployeeStatus(actual);
  checkWageOnlyAllocatedTips(actual);
  checkDependentCareBenefits(actual, expectedBenefits);
  const allowPlanCodes = hasTwoEmployerPaperFacts(state) || canConfirmJointEmployeePlans(state);
  if (!actual.box12Entries || actual.box12Entries.some(row => row.code !== "DD" && d(row.amount).gt(0) &&
    !(allowPlanCodes && ordinaryPlanPayrollFields.some(field => field === "box12Code" + row.code)))) {
    throw new Error("Review the reported Box 12 codes for this employee. Code W HSA contributions require Form 8889 review.");
  }
  if (allowPlanCodes) checkPrintedPayrollCodes(actual, entry);
  checkW2PayrollTaxes(actual, entry);
}

export async function inspectTwoEmployerOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, original: GuidedW2OriginalDraft, index: 0 | 1) {
  if (original.copyBDelivery !== "uploaded-original") return { ...original, attachment: undefined };
  const id = original.copyBDocumentId;
  if (!cache || !federalOrdinaryW2CopyBDocuments(workspace, state.taxYear).some(doc => doc.id === id)) {
    throw new Error("Select a completed same-year W-2 for each uploaded Copy B.");
  }
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  const file = await getCachedWorkspaceDocumentFile(cache, id);
  if (!file) throw new Error("Restore each original W-2 Copy B in this browser.");
  await verifyHouseholdOriginal(file, state, original, index);
  const attachment = { documentId: id, sha256: bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) };
  return { ...original, sourceReference: "workspace-copy-b:" + id, attachment };
}

export async function readSavedHouseholdCopies(
  state: GuidedFlowState, cache: string | null,
  originals: ReadonlyArray<ReturnType<typeof inputs>["paper"]["originalW2s"][number]>,
) {
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  return Promise.all(originals.map(async (original, index) => {
    if (original.copyBDelivery === "separate-paper") return undefined;
    const file = cache && await getCachedWorkspaceDocumentFile(cache, original.copyBDocumentId);
    if (!file) throw new Error("Restore each original W-2 Copy B in this browser.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytesToHex(sha256(bytes)) !== original.copyBDocumentSha256) throw new Error("The confirmed W-2 Copy B has changed.");
    await verifyHouseholdOriginal(file, state, original, index);
    return bytes;
  }));
}
