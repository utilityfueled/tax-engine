import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { prepareOhioW2PaperPacket, type OhioW2PaperDetails } from "@/pdf/ordinary-w2-paper-oh1040.js";
import { readGuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { buildGuidedOhioOverlay, buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import { prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { d } from "@/utils/decimal.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

export async function prepareSavedOhioW2PaperPacket(args: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  paper: OhioW2PaperDetails; template: Uint8Array; observedThrough?: string;
}) {
  const { state, workspace } = args;
  const sources = readGuidedFederalOrdinaryPaperSources(state);
  // Spec state/oh-w2-paper-extensions.yaml#saved-two-employers: two employers confirmed on the federal identified path.
  const two = sources ? null : prepareGuidedTwoEmployerPaperReturn(state);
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
  // This cohort has only wages. Check the saved state ledger against its primary
  // records and hold any additional withholding, allocation or other overlay.
  if (Object.keys(buildGuidedOhioOverlay(input, state, d(0))).length) {
    throw new Error("This Ohio return needs additional state sources or schedules.");
  }
  const paper = { ...args.paper }, template = Uint8Array.from(args.template);
  for (const copyB of sources ? [sources.originalW2] : two ? [...two.paper.originalW2s] : []) {
    if (copyB.copyBDelivery === "uploaded-original") {
      const file = args.cacheWorkspaceId && await getCachedWorkspaceDocumentFile(args.cacheWorkspaceId, copyB.copyBDocumentId);
      if (!file || bytesToHex(sha256(new Uint8Array(await file.arrayBuffer()))) !== copyB.copyBDocumentSha256) {
        throw new Error("Restore the original employee W-2 confirmed in this workspace.");
      }
    }
  }
  return prepareOhioW2PaperPacket({ input, paper, template });
}
