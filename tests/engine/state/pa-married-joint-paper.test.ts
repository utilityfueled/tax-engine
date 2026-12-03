/** Spec: state/pa-ordinary-w2-private-paper.yaml (joint-resident-child-late-minimum) */
import {expect, it} from "vitest";
import {calculatePAMarriedOrdinaryReturn} from "@/engine/state/pa-married-ordinary-return.js";
import {paMarriedDependentCareFixture} from "../../fixtures/pa-married-dependent-care.js";

it("deducts the late filing minimum from the married Schedule SP refund", () => {
  const {input, sources} = paMarriedDependentCareFixture({wages:["23625"], withholding:["725.29"], care:false});
  sources.timing.filingDate = sources.timing.asOfDate = "2026-12-03";
  sources.dispositions[0].refundRequested = "358";
  const [result] = calculatePAMarriedOrdinaryReturn(input, sources).returns;
  expect([result.pa40.taxLiability, result.pa40.stateWithholding, result.scheduleSP.forgivenessPercentage,
    result.scheduleSP.taxForgivenessCredit, result.pa40.totalPaymentsAndCredits, result.pa40.penaltiesAndInterest,
    result.pa40.netOverpayment].map(v => v.toFixed())).toEqual(["725","725","50","363","1088","5","358"]);
});

it("holds a late unpaid principal and the 2026 late household", () => {
  for(const [year,withheld] of [[2025,"450"],[2026,"725.29"]] as const) {
    const {input,sources}=paMarriedDependentCareFixture({year,wages:["23625"],withholding:[withheld],care:false});
    sources.timing.filingDate=sources.timing.asOfDate=`${year+1}-12-03`;
    expect(()=>calculatePAMarriedOrdinaryReturn(input,sources)).toThrow(/late|timely|rule pack/);
  }
});
