/** Spec: spec/federal/ordinary-w2-childless-eic.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn, prepareGuidedFederalChildlessEicReturn, guidedFlowForReviewPdfRequest } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithChildlessEic } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareSavedChildlessEicPaperPacket } from "@/lib/saved-childless-eic-paper-packet";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { fictionalGuidedEmptyEicHistory } from "../../fixtures/guided-eic-history";
import { printedRows } from "../../pdf/printed-page-text";

function worker(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const personal = state.sectionData["personal-info"]!;
  Object.assign(personal, { employmentValidSsnIssuedByDueDate: true, tinIssuedByDueDate: true,
    eicClaimantEligibility: { sourceTaxYear: String(year), sourceReference: "Employment card, home records and family information",
      sourceFactsConfirmed: true, primaryNonresidentAlienDuringYear: false, primaryQualifyingChildOfAnotherTaxpayer: false,
      primaryChildless: { mainHomeInUnitedStatesMoreThanHalfYear: true, countedMilitaryDutyOutsideUnitedStates: false } } });
  const history = fictionalGuidedEmptyEicHistory(personal, "single",year);
  history.reviewedThroughDate = history.preparationAsOfDate = currentLocalCivilDate();
  personal.eicDisallowanceHistory = history;
  Object.assign(state.sectionData["income-w2"]!.entries[0], { wages: "15000", federalWithheld: "500",
    socialSecurityWages: "15000", socialSecurityWithheld: "930", medicareWages: "15000", medicareWithheld: "217.50" });
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null,
    childlessEic: { incomeSourceReference: "Year-end bank and payroll records", noInvestmentIncomeConfirmed: true,
      noForeignIncomeOrForm2555Confirmed: true, ordinaryEligibleWagesOnlyConfirmed: true, noOtherItemsExceptEicConfirmed: true,
      ...(year === 2026 ? { originalReturnConfirmed: true, receiveBenefitConfirmed: true, usCitizenConfirmed: true } : {}) } };
  return { state, personal, history, draft };
}

it("checks the childless claimant and actual IRS history before allowing the earned income credit", () => {
  const { state, personal, draft } = worker(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  const candidate = prepareGuidedFederalChildlessEicReturn(state); assert.ok(candidate);
  const result = calculateOrdinaryW2WithChildlessEic(candidate.sources,candidate.workpaper,currentLocalCivilDate());
  expect(result.form1040.lines).toMatchObject({ "27a":"312","32":"312","33":"812","34":"812" });
  expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
  for (const key of ["noInvestmentIncomeConfirmed","noForeignIncomeOrForm2555Confirmed","ordinaryEligibleWagesOnlyConfirmed","noOtherItemsExceptEicConfirmed"]) {
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,childlessEic:{...draft.childlessEic,[key]:false}})).toThrow();
  }
  for (const [key,value] of [["employmentValidSsnIssuedByDueDate",false],["dateOfBirth","2004-06-01"],["eicDisallowanceHistory",undefined]] as const) {
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft({...state, sectionData:{...state.sectionData,"personal-info":{...personal,[key]:value}}},draft)).toThrow();
  }
  const history = personal.eicDisallowanceHistory!;
  for (const change of [{ reviewedThroughDate: "2026-03-01" }, { sourceFactsConfirmed: false }, { filers: [] }]) {
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft({...state,sectionData:{...state.sectionData,"personal-info":{...personal,eicDisallowanceHistory:{...history,...change}}}},draft)).toThrow();
  }
  personal.eicClaimantEligibility!.primaryChildless!.mainHomeInUnitedStatesMoreThanHalfYear = false;
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  personal.eicClaimantEligibility!.primaryChildless!.mainHomeInUnitedStatesMoreThanHalfYear = true;
  personal.eicClaimantEligibility!.primaryQualifyingChildOfAnotherTaxpayer=true;
  expect(prepareGuidedFederalChildlessEicReturn(state)).toBeNull();
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
});

it("prints the annual EIC, total payments and refund on the saved single worker return", async () => {
  for (const year of [2025,2026] as const) {
    const {state,draft}=worker(year);
    if(year===2026) expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,childlessEic:{...draft.childlessEic,usCitizenConfirmed:false}})).toThrow();
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened=parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
    const workspace=createWorkspaceRecord("childless-eic");workspace.returnSummary.targetTaxYear=year;
    const amount=year===2025?"312":"345",refund=year===2025?"812":"845";
    const packet=await prepareSavedChildlessEicPaperPacket({state:reopened,workspace,cacheWorkspaceId:null,
      template:await readFile(`forms/blank/${year}/f1040.pdf`),observedThrough:currentLocalCivilDate(),
      schedule3ATemplate:year===2026?await readFile("forms/blank/2026/f1040s3a-draft.pdf"):undefined,
      refundElection:{taxYear:year,refundAmount:refund,accountType:"checking",routingNumber:"021000021",accountNumber:"0001234500",confirmed:true}});
    expect(packet.lines).toMatchObject({"27a":amount,"33":refund,"35a":refund});
    const [second]=await printedRows(packet.form1040,[2]);
    const cell = (page: typeof second, x: number, y: number, w: number, h=12) => page.filter(i=>i.str.trim() && i.transform[4]>=x && i.transform[4]<x+w && i.transform[5]>=y && i.transform[5]<y+h).map(i=>i.str).join("").replaceAll(/\s/gu,"");
    expect(cell(second,410,year===2025?420:390,72)).toBe(amount);
    expect(cell(second,504,year===2025?312:270,72)).toBe(refund);
    if (packet.schedule3A) {
      const [schedule] = await printedRows(packet.schedule3A,[1]);
      expect(cell(schedule,36,684,410)).toBe("JordanAExample");
      expect(cell(schedule,450,684,124)).toBe("111223333");
      for (const [x,y,value] of [[412,606,amount],[412,576,"0"],[506,546,amount],[412,516,"0"],[412,486,"0"],[506,468,"0"],[506,402,amount],[506,270,"0"]] as const) {
        expect(cell(schedule,x,y,70)).toBe(value);
      }
      for (const y of [440,374,308]) expect(cell(schedule,66,y,9,8)).toBe("X");
      expect(schedule.some(i=>i.str.includes("DO NOT FILE"))).toBe(true);
    }
    expect(Boolean(packet.schedule3A)).toBe(year===2026);
  }
});
