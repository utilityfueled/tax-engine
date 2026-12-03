import { TaxYearInputSchema } from "@/models/inputs";
import { prepareOhioW2PaperPacket } from "@/pdf/ordinary-w2-paper-oh1040";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { d } from "@/utils/decimal";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { calculateGuidedJointReturn, prepareGuidedJointWageReturn } from "./guided-joint-wage-paper";
import { buildGuidedOhioOverlay, buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { readSavedHouseholdCopies, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import type { prepareSavedOhioW2PaperPacket } from "./saved-ohio-w2-paper-packet";

/** Spec: state/oh-ordinary-w2-private-paper.yaml#joint-one-earner. */
export async function prepareSavedOhioJointW2Paper(args: Parameters<typeof prepareSavedOhioW2PaperPacket>[0]) {
  const { state, workspace } = args;
  const family = prepareGuidedJointWageReturn(state);
  const workpaper = family?.workpaper;
  const child = workpaper && "childRecord" in workpaper && "ordinaryWagesAndChildCreditOnly" in workpaper
    && workpaper.ordinaryWagesAndChildCreditOnly === true && !("secondChildRecord" in workpaper) ? workpaper.childRecord : undefined;
  const wagesOnly = workpaper && "jointWagesOnlyConfirmed" in workpaper && workpaper.jointWagesOnlyConfirmed;
  if (state.taxYear !== 2025 || state.segmentation.stateCode !== "OH" || !family
    || (!wagesOnly && !child)
    || !("spouse" in family.paper) || !family.paper.spouse || family.paper.originalW2s.length < 1 || family.paper.originalW2s.length > 2
    || !workspaceMatchesTwoW2Originals(workspace, family.paper)) {
    throw new Error("Confirm each original W-2 and the spouse who earned it. If only one spouse earned wages, confirm who had no income.");
  }
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), state);
  const day = args.observedThrough ?? currentLocalCivilDate();
  const timing = input.ohioPayments?.currentTiming;
  if (timing?.kind !== "expected" || timing.asOfDate !== day || timing.expectedDate < day) {
    throw new Error("Confirm the Ohio account through today and the planned filing date.");
  }
  if (Object.keys(buildGuidedOhioOverlay(input, state, d(0))).length) {
    throw new Error("This return needs additional Ohio sources or schedules.");
  }
  await readSavedHouseholdCopies(state, args.cacheWorkspaceId, family.paper.originalW2s);
  const federal = calculateGuidedJointReturn(family.sources, family.workpaper, day);
  const form1040Agi = federal.lines["11a"];
  if (form1040Agi === undefined) throw new Error("Confirm the current federal Form 1040 adjusted gross income.");
  if (child && (family.paper.originalW2s.length !== 2 || !(child.relationship === "Son" || child.relationship === "Daughter") ||
      !d(federal.lines["19"]).gt(0) || [federal.lines["27a"], federal.lines["28"]].some(value => !d(value).isZero()))) {
    throw new Error("Confirm the two original wage statements and the child on the current federal return.");
  }
  return prepareOhioW2PaperPacket({ input, template: args.template, paper: args.paper,
    joint: { primary: family.paper, spouse: family.paper.spouse, form1040Agi, ...(child ? { child: { ...child, middleInitial: state.federalOrdinaryPaperDraft?.jointWages?.child?.ohioMiddleInitial ?? "" } } : {}) } });
}
