import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { prepareOhioW2PaperPacket, type OhioW2PaperDetails } from "@/pdf/ordinary-w2-paper-oh1040.js";
import { isOhioMoverPaperReturn, prepareOhioMoverW2PaperPacket } from "@/pdf/ordinary-w2-paper-oh1040-mover.js";
import { calculateTwoOrdinaryW2Form1040, calculateOrdinaryW2WithBankInterest, calculateOrdinaryW2WithOvertime } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { OrdinaryBankInterestSchema } from "@/models/ordinary-bank-interest.js";
import { hasGuidedBankInterestPaperFacts } from "./guided-bank-interest-paper";
import { prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOvertimeReturn, readGuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { buildGuidedOhioOverlay, buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";
import { prepareGuidedTwoEmployerPaperReturn, readSavedHouseholdCopies, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { d } from "@/utils/decimal.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

export async function prepareSavedOhioW2PaperPacket(args: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  paper: OhioW2PaperDetails; template: Uint8Array; observedThrough?: string;
  /** The exact 2025 IT NRC, needed only for a part-year or nonresident return (spec state/oh-mover-paper.yaml). */
  nrcTemplate?: Uint8Array;
}) {
  if (args.state.segmentation.filingStatus === "mfj") {
    const { prepareSavedOhioJointW2Paper } = await import("./saved-ohio-joint-w2-paper");
    return prepareSavedOhioJointW2Paper(args);
  }
  const { state, workspace } = args;
  const bankMode = hasGuidedBankInterestPaperFacts(state);
  const bank = bankMode ? prepareGuidedFederalBankInterestReturn(state) : null;
  const overtime = state.sectionData["additional-deductions"]?.schedule1A?.overtime?.length ? prepareGuidedFederalOvertimeReturn(state) : null;
  const sources = bank?.paper ?? overtime?.paper ?? readGuidedFederalOrdinaryPaperSources(state);
  const two = sources ? null : prepareGuidedTwoEmployerPaperReturn(state);
  if (bankMode && !(two?.sources.bankInterest || bank && !bank.sources.secondBankInterest && OrdinaryBankInterestSchema.safeParse(bank.sources.bankInterest).success)) {
    throw new Error("Confirm each W-2 and one domestic Form 1099-INT with interest in Box 1 only for this Ohio return.");
  }
  const taxYear = sources?.taxYear ?? two?.paper.taxYear;
  const inWorkspace = sources ? workspaceMatchesOrdinaryW2Original(workspace, sources) : two ? workspaceMatchesTwoW2Originals(workspace, two.paper) : false;
  if (taxYear !== 2025 || state.segmentation.stateCode !== "OH" || !inWorkspace) {
    throw new Error("Confirm your 2025 single W-2 return, federal paper details and Ohio residency in this workspace.");
  }
  const draft = buildTaxInputFromGuidedData(state);
  if (!draft) throw new Error("Complete the W-2, taxpayer and Ohio state sections before preparing the state return.");
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(draft), state);
  const observed = args.observedThrough ?? currentLocalCivilDate();
  const timing = input.ohioPayments?.currentTiming;
  if (timing?.kind !== "expected" || timing.asOfDate !== observed || timing.expectedDate < observed) {
    throw new Error("In State Return, confirm the Ohio account through today and your actual planned filing date.");
  }
  // Reconcile the saved state ledger and hold additional withholding, allocations or other overlays.
  if (Object.keys(buildGuidedOhioOverlay(input, state, d(0))).length) {
    throw new Error("This Ohio return needs additional state sources or schedules.");
  }
  const paper = { ...args.paper }, template = Uint8Array.from(args.template);
  if (sources?.originalW2.copyBDelivery === "uploaded-original") {
    const { copyBDocumentId, copyBDocumentSha256 } = sources.originalW2;
    const original = args.cacheWorkspaceId && await readSingleW2CopyB(state, args.cacheWorkspaceId, copyBDocumentId, copyBDocumentSha256);
    if (!original) throw new Error("Restore the original employee W-2 confirmed in this workspace.");
  } else if (two) {
    await readSavedHouseholdCopies(state, args.cacheWorkspaceId, two.paper.originalW2s);
  }
  // Spec state/oh-mover-paper.yaml#saved-reopened: a part-year or nonresident return adds the IT NRC page.
  if (isOhioMoverPaperReturn(input)) {
    if (bankMode) throw new Error("The Ohio bank-interest paper return requires full-year Ohio residency.");
    if (overtime) throw new Error("The Ohio overtime paper return requires full-year Ohio residency.");
    if (!args.nrcTemplate) throw new Error("The Ohio IT NRC form is needed for a part-year or nonresident return.");
    return prepareOhioMoverW2PaperPacket({ input, paper, template, nrcTemplate: Uint8Array.from(args.nrcTemplate) });
  }
  const bankForm1040Agi = two?.sources.bankInterest
    ? calculateTwoOrdinaryW2Form1040(two.sources, two.workpaper, observed).lines["11a"]
    : bank ? calculateOrdinaryW2WithBankInterest(bank.sources, bank.workpaper, observed).lines["11a"] : undefined;
  const overtimeForm1040Agi = overtime ? calculateOrdinaryW2WithOvertime(overtime.sources, overtime.workpaper, observed).form1040.lines["11a"] : undefined;
  return prepareOhioW2PaperPacket({ input, paper, template, bankForm1040Agi, overtimeForm1040Agi });
}
