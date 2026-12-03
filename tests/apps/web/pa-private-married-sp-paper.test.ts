/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml (married-schedule-sp-held). */
import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { blankTemplate, paperPrint, saveAndReopen } from "./pa-private-paper-sources";

// These families have basic child-credit confirmations only. A positive EIC claim also
// requires the refundable-family eligibility and history records for both spouses.
const children = [
  { firstName: "Avery", lastName: "River", ssn: "345-67-8910", dateOfBirth: "2017-04-07" },
  { firstName: "Rowan", lastName: "River", ssn: "345-67-8911", dateOfBirth: "2019-09-12" },
];

const childFacts = (relationship: "Son" | "Daughter") => ({ sourceReference: `Fictional family records (${relationship})`, relationship,
  sharedUsHomeConfirmed: true, dependencyTestsConfirmed: true, noForm8862Required: true, fullTimeStudent: false, permanentlyDisabled: false,
  ordinaryWagesAndChildCreditOnly: true });

function marriedFamily(count: 1 | 2, wages: string) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.filingStatus = "mfj";
  state.segmentation.stateCode = "PA";
  const personal = state.sectionData["personal-info"];
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.ok(personal?.standardDeductionFacts && w2);
  personal.spouse = { firstName: "Casey", lastName: "River", ssn: "234-56-7888", dateOfBirth: "1983-01-01",
    usResidencyMonths: "12", employmentValidSsnIssuedByDueDate: true };
  personal.livedWithSpouseAtAnyTimeDuringYear = true;
  Object.assign(personal.standardDeductionFacts, { spouseBlind: false, spouseCanBeClaimedAsDependent: false, spouseDeceased: false });
  personal.dependentCount = String(count);
  personal.employmentValidSsnIssuedByDueDate = true;
  personal.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0" };
  personal.dependents = children.slice(0, count).map(child => ({ ...child, monthsLivedWithYou: "12", relationship: "child",
    qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForEIC: true, qualifiesForODC: false }));
  // 33,124.60 x 6.2% = 2,053.7252 -> 2,053.73; x 1.45% = 480.3067 -> 480.31.
  Object.assign(w2, { wages, federalWithheld: "900.00", socialSecurityWages: wages, socialSecurityWithheld: "2053.73", medicareWages: wages,
    medicareWithheld: "480.31", accountHolder: "primary" });
  const draft = { ...ordinaryW2PaperFacts(2025), jointWages: { spouseMiddleInitial: "J", spouseOccupation: "Homemaker", bothAgreeToFile: true,
    spouseCampaignFund: false, spouseMainHome: true, spouseIpPin: false, spouseDigitalAssets: false, spouseWorkAuthorized: null,
    // A count other than one child skips the child facts, so the wages-only answer is what the joint step reads.
    onlyWagesConfirmed: count === 1 ? undefined : true,
    child: childFacts("Daughter"), ...(count === 2 ? { secondChild: childFacts("Son") } : {}) } };
  return { state, draft };
}

const shapes = {
  "two-child Schedule SP 50 percent": { count: 2, wages: "33124.60",
    message: "Review the EIC when income falls below the annual filing-status limit." },
  "one-child EIC below the phase-out": { count: 1, wages: "33124.60", message: "Review the EIC when income falls below the annual filing-status limit." },
} as const;

it.each(Object.keys(shapes))("holds the married joint %s return at the identified federal joint paper step", async name => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const shape = shapes[name as keyof typeof shapes];
  const { state, draft } = marriedFamily(shape.count, shape.wages);
  const workspace = createWorkspaceRecord("private-pa-married-sp");
  workspace.returnSummary.targetTaxYear = 2025;
  const reopened = saveAndReopen(workspace.id, state);
  expect(() => confirmJointWagePaperDraft(reopened, draft)).toThrow(shape.message);
  expect(prepareGuidedJointWageReturn(reopened)).toBeNull();
  await expect(prepareSavedPennsylvaniaW2PaperPacket({ state: reopened, workspace, cacheWorkspaceId: workspace.id,
    template: await blankTemplate("pa-40"), paper: { ...paperPrint, payment: "none" }, observedThrough: "2026-04-10" }))
    .rejects.toThrow(/Confirm the 2025 taxpayer, original W-2 and Pennsylvania return/);
});
