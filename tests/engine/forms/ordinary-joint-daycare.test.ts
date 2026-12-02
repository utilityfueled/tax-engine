/** Spec: spec/federal/ordinary-joint-daycare-paper.yaml */
import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { calculateJointFamilyForm1040, digestJointDaycareSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { jointDaycareInterview } from "../../fixtures/ordinary-joint-daycare";

function packet() {
  const {state,draft} = jointDaycareInterview(2025);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state,draft);
  const prepared = prepareGuidedJointWageReturn(state);
  assert.ok(prepared);
  if (!("dependentCare" in prepared.sources) || !prepared.sources.dependentCare || !("spouseEarnedIncome" in prepared.sources.dependentCare) ||
      !("daycareReceipt" in prepared.workpaper) || !prepared.workpaper.daycareReceipt) throw new Error("Missing joint daycare records");
  return {sources:{...prepared.sources,dependentCare:prepared.sources.dependentCare},workpaper:{...prepared.workpaper,daycareReceipt:prepared.workpaper.daycareReceipt}};
}

it("uses each wage owner's earned income independent of W-2 order", () => {
  const {sources,workpaper} = packet();
  const reordered = {...sources,w2s:[...sources.w2s].reverse()};
  const evidence = {...workpaper,originalW2s:[...workpaper.originalW2s].reverse(),canonicalInputSha256:digestJointDaycareSources(reordered)};
  const result = calculateJointFamilyForm1040(reordered,evidence,"2026-12-02");
  assert.ok(result.daycare);
  const lines = Object.fromEntries(result.daycare.calculation.lines.map(row => [row.line,row.value.toFixed()]));
  expect([lines["4"],lines["5"],lines["6"],lines["11"]]).toEqual(["78000","2000","2000","400"]);
  for (const incorrect of [{primaryEarnedIncome:"80000"}, {spouseEarnedIncome:"78000"}, {spouseEarnedIncome:"2000.01"}]) {
    const stale = {...sources,dependentCare:{...sources.dependentCare,...incorrect}};
    expect(() => calculateJointFamilyForm1040(stale,{...workpaper,canonicalInputSha256:digestJointDaycareSources(stale)},"2026-12-02")).toThrow(/income|wages/i);
  }
});

it("requires both wage originals, one matched child, a separate direct-payment receipt and zero benefits", () => {
  const {sources, workpaper} = packet();
  for (const patch of [{w2s:sources.w2s.slice(0,1)}, {dependentCareBenefits:{}}, {bankInterest:{}},
    {dependentCare:{...sources.dependentCare,spouseEarnedIncome:undefined}}, {dependentCare:{...sources.dependentCare,receivedBenefits:true}},
    {dependentCare:{...sources.dependentCare,usesDeemedIncome:true}},
    {taxpayer:{...sources.taxpayer,dependents:[...sources.taxpayer.dependents,...sources.taxpayer.dependents]}}]) {
    expect(() => digestJointDaycareSources({...sources,...patch})).toThrow();
  }
  for (const w2 of workpaper.originalW2s) {
    expect(() => calculateJointFamilyForm1040(sources,{...workpaper,daycareReceipt:{...workpaper.daycareReceipt,reference:w2.sourceReference}},"2026-12-02")).toThrow();
  }
  const unpaid = {...sources,dependentCare:{...sources.dependentCare,expenses:"0",providers:sources.dependentCare.providers.map(provider => ({...provider,amountPaid:"0"})),
    qualifyingPersons:sources.dependentCare.qualifyingPersons.map(person => ({...person,qualifiedExpenses:"0"}))}};
  expect(() => calculateJointFamilyForm1040(unpaid,{...workpaper,canonicalInputSha256:digestJointDaycareSources(unpaid)},"2026-12-02")).toThrow();
  for (const index of [0,1]) {
    const w2s=sources.w2s.map((w2,i) => i===index ? {...w2,box10DependentCareBenefits:"0.01"} : w2);
    const originalW2s=workpaper.originalW2s.map((w2,i) => i===index ? {...w2,record:{...w2.record,box10DependentCareBenefits:"0.01"}} : w2);
    const data={...sources,w2s};
    expect(() => calculateJointFamilyForm1040(data,{...workpaper,originalW2s,canonicalInputSha256:digestJointDaycareSources(data)},"2026-12-02")).toThrow();
  }
});
