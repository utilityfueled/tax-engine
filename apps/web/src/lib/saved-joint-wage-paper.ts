import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareJointEducationPaperPacket, prepareHeadOfHouseholdChildPacket, prepareJointFamilyPaperPacket, prepareJointOrdinaryWagePaperPacket, prepareJointWagesWithInterestPaperPacket, prepareJointWageWithQualifiedDividendPacket } from "@/pdf/ordinary-w2-paper-1040";
import { d } from "@/utils/decimal";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "./guided-interview-flow";
import { prepareGuidedJointWageReturn } from "./guided-joint-wage-paper";
import { readSavedHouseholdCopies, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";

export async function prepareSavedJointWagePacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; form8863Template?:Uint8Array; scheduleBTemplate?: Uint8Array; form2441Template?: Uint8Array; schedule3Template?: Uint8Array; schedule8812Template?: Uint8Array; scheduleEicTemplate?: Uint8Array; schedule3ATemplate?: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedJointWageReturn(input.state);
  if (!confirmed || !workspaceMatchesTwoW2Originals(input.workspace, confirmed.paper)) {
    throw new Error("Match the original employee Copy B for each employer to this return.");
  }
  const copyBs = await readSavedHouseholdCopies(input.state, input.cacheWorkspaceId, confirmed.paper.originalW2s);
  const payload = {
    ...confirmed, workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    template: input.template, observedThrough: input.observedThrough, copyBs, refundElection: input.refundElection,
  };
  if (confirmed.sources && "tuition" in confirmed.sources && confirmed.sources.tuition) {
    if (!input.schedule3Template || !input.form8863Template) throw new Error("Load Schedule 3 and Form 8863 for the education credit.");
    return prepareJointEducationPaperPacket({...payload,schedule3Template:input.schedule3Template,form8863Template:input.form8863Template,schedule3ATemplate:input.schedule3ATemplate});
  }
  if ("dividend" in confirmed.sources && confirmed.sources.dividend) {
    const { originalDividendCopy } = confirmed.paper;
    const dividendOriginal = "dividendOriginal" in confirmed.paper ? confirmed.paper.dividendOriginal : undefined;
    if (!dividendOriginal || !originalDividendCopy) throw new Error("Reconfirm the original 2025 Form 1099-DIV.");
    const { readDividendOriginal } = await import("./federal-dividend-paper-original");
    const { bytes } = await readDividendOriginal(input.cacheWorkspaceId, originalDividendCopy.documentId, dividendOriginal, originalDividendCopy.sha256);
    const packet = await prepareJointWageWithQualifiedDividendPacket({ ...payload, scheduleBTemplate: input.scheduleBTemplate });
    return d(confirmed.sources.dividend.federalWithheld).gt(0)
      ? { ...packet, dividendCopy: bytes }
      : { ...packet, dividendRecordCopy: bytes };
  }
  if ("bankInterest" in confirmed.sources && !("childRecord" in confirmed.workpaper)) {
    return prepareJointWagesWithInterestPaperPacket({ ...payload, scheduleBTemplate: input.scheduleBTemplate });
  }
  if ("childRecord" in confirmed.workpaper) {
    if (!input.schedule8812Template) throw new Error("Load the annual Schedule 8812 for the child credit.");
    const family = { ...payload, scheduleEicTemplate: input.scheduleEicTemplate, schedule3ATemplate: input.schedule3ATemplate, scheduleBTemplate: input.scheduleBTemplate, schedule8812Template: input.schedule8812Template,
      form2441Template: input.form2441Template, schedule3Template: input.schedule3Template };
    return "homeRecord" in confirmed.workpaper
      ? prepareHeadOfHouseholdChildPacket(family)
      : prepareJointFamilyPaperPacket(family);
  }
  return prepareJointOrdinaryWagePaperPacket(payload);
}
