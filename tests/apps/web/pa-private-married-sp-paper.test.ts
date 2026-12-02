/** Spec: spec/state/pa-ordinary-w2-private-paper.yaml (married-schedule-sp-held). */
import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { blankTemplate, paperPrint, saveAndReopen } from "./pa-private-paper-sources";

// Married full-year Pennsylvania residents filing jointly (PA filing status J) with dependent children, where only
// the taxpayer has a W-2. With two children the 2025 Schedule SP eligibility income limit for 100 percent forgiveness
// is 13,000 + 2 x 9,500 = 32,000, so a $33,124.60 W-2 falls in the 50 percent band (33,000.01 to 33,250). The same
// family has a positive federal EIC, so the Working Pennsylvanians Tax Credit applies and the department needs the
// filed federal Form 1040. The identified federal joint paper step admits at most one child and refuses a child whose
// EIC is not phased out, so the federal return and with it the private PA-40 J, Schedule SP and 1040 copy are held.
// Main's joint step (1f23af3d, a4a5174a) now admits one or two qualifying children, but only once wages reach the 2025
// joint EIC completed phase-out ($57,554 one child, $64,430 two); there is no joint EIC path. These SP families sit far
// below it, so they stop at "Review the EIC when income falls below the annual filing-status limit."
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
