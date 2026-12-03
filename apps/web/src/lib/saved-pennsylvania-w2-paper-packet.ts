import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { sha256 } from "@noble/hashes/sha2.js";
import Decimal from "decimal.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { preparePennsylvaniaW2PaperPacket, type OrdinaryPennsylvaniaPaperIdentity, type PennsylvaniaPaperW2Statement } from "@/pdf/ordinary-w2-paper-pa40.js";
import { oneDelawareResidentCreditClaim } from "@/pdf/pa-resident-credit-paper.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { prepareGuidedEmployerPensionReturn, prepareGuidedFederalSocialSecurityReturn, prepareGuidedEmployerHsaReturn, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOvertimeReturn, prepareGuidedFederalSideBusinessReturn, readGuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { prepareGuidedTwoEmployerPaperReturn, readSavedBankCopy, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { inspectDelawareW2PaperOriginal, inspectPennsylvaniaW2PaperOriginal } from "./uploaded-document-detection";
import { readFiledDelawareReturn } from "./saved-pennsylvania-delaware-return";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

type ConfirmedOriginal = { copyBDelivery: "uploaded-original"; copyBDocumentId: string; copyBDocumentSha256: string }
  | { copyBDelivery: "separate-paper" };

/** The confirmed federal Copy B originals: one W-2, or two employers through the two-employer confirmation. */
function confirmedOriginals(state: GuidedFlowState, workspace: ReturnWorkspaceRecord) {
  const residency = state.sectionData["state-return"]?.paResidencySources?.residency.status;
  const isResident = residency === "resident";
  const single = readGuidedFederalOrdinaryPaperSources(state) ?? (isResident ? prepareGuidedFederalOvertimeReturn(state)?.paper : null);
  if (single) {
    return { taxYear: single.taxYear, occupation: single.occupation, originals: [single.originalW2] as ConfirmedOriginal[],
      inWorkspace: workspaceMatchesOrdinaryW2Original(workspace, single) };
  }
  // Wages and one cash service business confirmed through the identified federal Schedule C step (Schedule C, SE, 8995).
  const business = prepareGuidedFederalSideBusinessReturn(state);
  if (business) {
    return { taxYear: business.paper.taxYear, occupation: business.paper.occupation, originals: [business.paper.originalW2] as ConfirmedOriginal[],
      inWorkspace: workspaceMatchesOrdinaryW2Original(workspace, business.paper) };
  }
  // Both federal statements must pass the same saved-original checks before the state ledgers are replayed.
  const interest = prepareGuidedFederalBankInterestReturn(state);
  if (interest?.sources.secondBankInterest && !isResident) {
    throw new Error("Two bank statements require confirmed Pennsylvania full-year residency and both dated interest ledgers.");
  }
  if (interest) {
    return { taxYear: interest.paper.taxYear, occupation: interest.paper.occupation, originals: [interest.paper.originalW2] as ConfirmedOriginal[],
      inWorkspace: workspaceMatchesOrdinaryW2Original(workspace, interest.paper) };
  }
  // One W-2 with an employer HSA contribution (code W) confirmed through the identified federal Form 8889 step. The PA
  // engine excludes code W only when the Form 8889 reconciles it (72 P.S. 7303(a.6)); a personal deposit holds for Schedule O.
  const hsa = prepareGuidedEmployerHsaReturn(state);
  if (hsa) {
    return { taxYear: hsa.paper.taxYear, occupation: hsa.paper.occupation, originals: [hsa.paper.originalW2] as ConfirmedOriginal[],
      inWorkspace: workspaceMatchesOrdinaryW2Original(workspace, hsa.paper) };
  }
  const pension = prepareGuidedEmployerPensionReturn(state);
  const retirement = pension ?? prepareGuidedFederalSocialSecurityReturn(state);
  if (retirement) {
    return { taxYear: retirement.paper.taxYear, occupation: retirement.paper.occupation, originals: [retirement.paper.originalW2] as ConfirmedOriginal[],
      inWorkspace: workspaceMatchesOrdinaryW2Original(workspace, retirement.paper), pensionEvidence: pension?.workpaper.pensionEvidence };
  }
  const two = prepareGuidedTwoEmployerPaperReturn(state);
  if (!two || (two.sources.bankInterest && !residency)) return null;
  return { taxYear: two.paper.taxYear, occupation: two.paper.occupation, originals: [...two.paper.originalW2s] as ConfirmedOriginal[],
    inWorkspace: workspaceMatchesTwoW2Originals(workspace, two.paper) };
}

/** Prepare private physical papers from the saved 2025 interview and the originals in local storage. */
export async function prepareSavedPennsylvaniaW2PaperPacket(args: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string;
  template: Uint8Array;
  paper: OrdinaryPennsylvaniaPaperIdentity & { payment: "none" | "mypath" };
  observedThrough?: string;
  w2rwTemplate?: Uint8Array;
  scheduleATemplate?: Uint8Array;
  scheduleCTemplate?: Uint8Array;
  scheduleGLTemplate?: Uint8Array;
}) {
  const { state, workspace, cacheWorkspaceId } = args;
  const confirmed = confirmedOriginals(state, workspace);
  if (confirmed?.taxYear !== 2025 || workspace.returnSummary.targetTaxYear !== 2025 || state.segmentation.stateCode !== "PA") {
    throw new Error("Confirm the 2025 taxpayer, original W-2 and Pennsylvania return before preparing these private papers.");
  }
  if (!cacheWorkspaceId || !confirmed.inWorkspace || confirmed.originals.some(original => original.copyBDelivery !== "uploaded-original")) {
    throw new Error("This Pennsylvania packet needs the confirmed original W-2 in the current workspace.");
  }
  await readSavedBankCopy(state, cacheWorkspaceId);
  const draft = buildTaxInputFromGuidedData(state);
  if (!draft) throw new Error("Complete the saved Pennsylvania return and its original source facts.");
  // Spec: state/pa-ordinary-w2-private-paper.yaml#paper-ignores-local-eit-draft. The PA-40 never reads the local EIT records
  // (pa-local-eit-final-return.yaml#guided-interview), so, as the preview does, the local draft is left out before the
  // originals are built; an unfinished local return cannot hold the PA-40.
  const stateData = state.sectionData["state-return"];
  const paState = stateData?.paLocalEITSources
    ? { ...state, sectionData: { ...state.sectionData, "state-return": { ...stateData, paLocalEITSources: undefined } } } : state;
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(draft), paState);
  const delaware = oneDelawareResidentCreditClaim(input);
  const filedDelawareReturn = delaware ? await readFiledDelawareReturn(cacheWorkspaceId, delaware.filedReturn) : undefined;
  const observedThrough = args.observedThrough ?? currentLocalCivilDate();
  const paper = { ...args.paper };
  const template = Uint8Array.from(args.template);
  const statements: PennsylvaniaPaperW2Statement[] = [];
  for (const [index, source] of confirmed.originals.entries()) {
    if (source.copyBDelivery !== "uploaded-original") throw new Error("This Pennsylvania packet needs the confirmed original W-2 in the current workspace.");
    const file = await getCachedWorkspaceDocumentFile(cacheWorkspaceId, source.copyBDocumentId);
    if (!file) throw new Error("Restore the original W-2 in this browser before preparing the Pennsylvania packet.");
    const wageStatement = new Uint8Array(await file.arrayBuffer());
    if (bytesToHex(sha256(wageStatement)) !== source.copyBDocumentSha256) {
      throw new Error("The confirmed Pennsylvania W-2 has changed.");
    }
    const w2 = input.w2s[index];
    // A W-2 whose only state row is another state has no Pennsylvania row to read.
    const pennsylvaniaRow = w2?.stateLocalSources?.stateRows.some(row => row.state === "PA") ?? true;
    // Read Box 5 above Box 16 for any W-2 so the builder gives its own W-2 RW message (adversarial review item 9).
    const paWages = w2?.stateLocalSources?.stateRows.find(row => row.state === "PA")?.wages ?? w2?.stateWages ?? "0";
    const medicareAboveStateWages = new Decimal(w2?.medicareWages ?? "0").gt(paWages);
    // A reciprocal-state resident's refund claim may print the home-state row first and the PA row second.
    const reciprocalState = input.paReciprocitySources?.segments.find(segment => segment.originalIndex === index)?.reciprocalState;
    const original = delaware ? await inspectDelawareW2PaperOriginal(file).catch(() => null)
      : pennsylvaniaRow ? await inspectPennsylvaniaW2PaperOriginal(file, { medicareAboveStateWages, ...(reciprocalState ? { reciprocalState } : {}) })
        .catch(() => null) : null;
    if (delaware && !original) throw new Error("Use the complete printed W-2 with its sole Delaware wages and withholding row.");
    if (pennsylvaniaRow && !original) throw new Error("Use the complete printed W-2 with its single Pennsylvania wages and withholding row.");
    statements.push({ original, wageStatement, wageStatementSha256: source.copyBDocumentSha256 });
  }
  const [first, second] = statements;
  if (!first) throw new Error("This Pennsylvania packet needs the confirmed original W-2 in the current workspace.");
  // Either entered W-2 may be the one without a Pennsylvania row (for example a mover's earlier out-of-state job).
  if (!statements.some(statement => statement.original)) throw new Error("Use the complete printed W-2 with its single Pennsylvania wages and withholding row.");
  const proof = confirmed.pensionEvidence;
  if (proof && (!("firstPaymentDate" in proof) || input.paResidencySources?.retirementSources?.statements[0]?.qualification.distributionDate !== proof.firstPaymentDate)) {
    throw new Error("Match the first pension payment date in the Pennsylvania plan records to the federal retirement statement.");
  }
  const pensionCopyB = proof?.copyBDelivery === "local-copy-b"
    ? await (await import("./ordinary-pension-copy-b")).readConfirmedPensionCopyB(state, proof, cacheWorkspaceId) : undefined;
  const packet = await preparePennsylvaniaW2PaperPacket({ input, paper, observedThrough, occupation: confirmed.occupation, original: first.original, template,
    wageStatement: first.wageStatement, wageStatementSha256: first.wageStatementSha256, ...(second ? { secondW2: second } : {}),
    ...(args.w2rwTemplate ? { w2rwTemplate: Uint8Array.from(args.w2rwTemplate) } : {}),
    ...(args.scheduleATemplate ? { scheduleATemplate: Uint8Array.from(args.scheduleATemplate) } : {}),
    ...(args.scheduleCTemplate ? { scheduleCTemplate: Uint8Array.from(args.scheduleCTemplate) } : {}),
    ...(filedDelawareReturn && args.scheduleGLTemplate ? { residentCreditPaper: { filedDelawareReturn,
      scheduleGLTemplate: Uint8Array.from(args.scheduleGLTemplate) } } : {}) });
  return { ...packet, pensionCopyB };
}
