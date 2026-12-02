import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { calculateTwoOrdinaryW2Form1040, digestTwoOrdinaryW2Form1040Sources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { collectTwoEmployerOriginal, federalOrdinaryW2CopyBDocuments,
  type GuidedFederalOrdinaryPaperDraft, type GuidedW2OriginalDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { guidedSourceValuesSnapshot } from "./guided-source-confirmation";
import { parseGuidedCurrency } from "./guided-currency";
import { isStartedW2 } from "./guided-w2-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export function hasTwoEmployerPaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages"
    && state.segmentation.lifeEvents.length === 0 && state.sectionData["income-w2"]?.entries.filter(isStartedW2).length === 2;
}

function inputs(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  if (!hasTwoEmployerPaperFacts(state) || !draft.secondW2) throw new Error("Review both W-2 originals before confirming.");
  const first = collectTwoEmployerOriginal(state, draft, 0);
  const second = collectTwoEmployerOriginal(state, { ...draft, ...draft.secondW2, attachment: draft.secondW2.attachment }, 1);
  const originalW2s = [first.paper.originalW2, second.paper.originalW2] as const;
  if (originalW2s[0].copyBDelivery === "uploaded-original" && originalW2s[1].copyBDelivery === "uploaded-original"
    && (originalW2s[0].copyBDocumentId === originalW2s[1].copyBDocumentId ||
      originalW2s[0].copyBDocumentSha256 === originalW2s[1].copyBDocumentSha256)) throw new Error("Select a distinct original for each employer.");
  const { originalW2: _first, ...identity } = first.paper;
  const { w2, ...commonSources } = first.sources;
  const sources = { ...commonSources, w2s: [w2, second.sources.w2] as const };
  const { originalW2, onlyOrdinaryWagesAndWithholdingConfirmed: _single, ...common } = first.workpaper;
  const workpaper = { ...common, onlyTwoOrdinaryW2sAndWithholdingConfirmed: true as const,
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

const name = (value: string) => value.trim().normalize("NFKC").replace(/\s+/gu, " ").toUpperCase();

export async function inspectTwoEmployerOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, original: GuidedW2OriginalDraft, index: 0 | 1) {
  if (original.copyBDelivery !== "uploaded-original") return { ...original, attachment: undefined };
  const id = original.copyBDocumentId;
  if (!cache || !federalOrdinaryW2CopyBDocuments(workspace, state.taxYear).some(doc => doc.id === id)) {
    throw new Error("Select a completed same-year W-2 for each uploaded Copy B.");
  }
  const { getCachedWorkspaceDocumentFile } = await import("./workspace-document-file-cache");
  const file = await getCachedWorkspaceDocumentFile(cache, id);
  const { inspectFederalW2PaperOriginal } = await import("./uploaded-document-detection");
  const actual = file && await inspectFederalW2PaperOriginal(file);
  const entry = state.sectionData["income-w2"]?.entries.filter(isStartedW2)[index];
  if (!file || !actual || !entry || actual.year !== state.taxYear || actual.employerEin !== entry.employerEin.replaceAll("-", "") ||
      actual.employeeSsn !== original.employeeSsn.replaceAll("-", "") || actual.lastName !== name(original.employeeLastName) ||
      actual.firstNameAndInitial !== name([original.employeeFirstName, original.employeeMiddleInitial].filter(Boolean).join(" ")) ||
      !parseGuidedCurrency(actual.wages).eq(parseGuidedCurrency(entry.wages)) ||
      !parseGuidedCurrency(actual.federalWithholding).eq(parseGuidedCurrency(entry.federalWithheld))) {
    throw new Error("Check the employer EIN, employee name and SSN, and Boxes 1 and 2 on this Copy B. If the PDF cannot be read, confirm the paper original separately.");
  }
  const attachment = { documentId: id, sha256: bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) };
  return { ...original, sourceReference: "workspace-copy-b:" + id, attachment };
}
