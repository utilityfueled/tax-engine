/** Spec: spec/federal/ordinary-w2-senior-paper.yaml */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { calculateOrdinaryW2WithSeniorDeduction } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalSeniorReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareSavedSeniorPaperPacket } from "@/lib/saved-overtime-paper-packet";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { currentLocalCivilDate } from "@/utils/civil-date";

function senior(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.lifeEvents = ["additional-deductions"];
  const dateOfBirth = `${year-64}-01-01`;
  const personal = state.sectionData["personal-info"]!;
  Object.assign(personal, {dateOfBirth, employmentValidSsnIssuedByDueDate: true});
  const w2 = state.sectionData["income-w2"]!.entries[0];
  Object.assign(w2, { wages: "35000", federalWithheld: "2000", socialSecurityWages: "35000", socialSecurityWithheld: "2170", medicareWages: "35000", medicareWithheld: "507.50" });
  state.sectionData["additional-deductions"] = {schedule1A: {...emptySchedule1AData, sourceTaxYear: String(year), sourceReference: "Current year MAGI worksheet",
    sourceFactsConfirmed: true, allSourcesIncluded: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
    overtime: [], businessTips: [], employeeTips: [], vehicleLoans: [], seniorOwners: ["primary"] }};
  const draft = {...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, seniorEvidence: {
    sourceTaxYear: String(year), dateOfBirth, ssn: "111-22-3333", identityReference: "Birth record and Social Security card",
    noOtherItemsExceptSeniorConfirmed: true, noForeignExclusionsConfirmed: true }};
  return {state, draft, personal, w2};
}

it("reconciles January 1, source dates, identity and single-filer phaseout", () => {
  for (const year of [2025,2026] as const) {
    const {state,draft,personal,w2} = senior(year);
    for (const change of [{ssn: "333-44-5555"},{sourceTaxYear: "2024"},{dateOfBirth: `${year-64}-01-02`},{noForeignExclusionsConfirmed:false}]) {
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,seniorEvidence:{...draft.seniorEvidence,...change}})).toThrow();
    }
    personal.dateOfBirth = `${year-64}-01-02`;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,seniorEvidence:{...draft.seniorEvidence,dateOfBirth:personal.dateOfBirth}})).toThrow();
    personal.dateOfBirth = draft.seniorEvidence.dateOfBirth;
    for (const [wages,ss,medicare,expected] of [["75000","4650","1087.50","6000"],["75025","4651.55","1087.86","5998"],["80000","4960","1160","5700"]]) {
      Object.assign(w2,{wages,socialSecurityWages:wages,socialSecurityWithheld:ss,medicareWages:wages,medicareWithheld:medicare});
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
      const confirmed = prepareGuidedFederalSeniorReturn(state);assert.ok(confirmed);
      const result = calculateOrdinaryW2WithSeniorDeduction(confirmed.sources,confirmed.workpaper,currentLocalCivilDate());
      expect(result.form1040.lines[year===2025?"13b":"13a"]).toBe(expected);
    }
    personal.employmentValidSsnIssuedByDueDate = false;
    expect(prepareGuidedFederalSeniorReturn(state)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});

it("prints the independently sourced age allowance and senior deduction after reopening", async () => {
  for(const year of [2025,2026] as const) {
    const {state,draft} = senior(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
    const workspace = createWorkspaceRecord("senior");workspace.returnSummary.targetTaxYear=year;
    const historical = year===2025;
    const packet = await prepareSavedSeniorPaperPacket({state:reopened,workspace,cacheWorkspaceId:null,observedThrough:currentLocalCivilDate(),
      template:await readFile(`forms/blank/${year}/f1040.pdf`),schedule1ATemplate:await readFile(`forms/blank/${year}/f1040s1a.pdf`),
      refundElection:{taxYear:year,refundAmount:historical?"872":"912",accountType:"checking",routingNumber:"021000021",accountNumber:"0001234500",confirmed:true}});
    const [page] = await printedRows(packet.form1040,[2]);
    function cell(items: typeof page, x: number, y: number, w=72) {
      return items.filter(i=>i.transform[4]>=x&&i.transform[4]<x+w&&i.transform[5]>=y&&i.transform[5]<y+12).map(i=>i.str).join("").replaceAll(/\s/gu,"");
    }
    expect(cell(page,504,684)).toBe(historical?"17750":"18150");
    if (!historical) expect(printed1040Amount(page,"12f")).toBe("");
    expect(printed1040Amount(page,historical?"13b":"13a")).toBe("6000");
    expect(cell(page,504,historical?636:624)).toBe(historical?"11250":"10850");
    expect(cell(page,504,historical?624:612)).toBe(historical?"1128":"1088");
    expect(cell(page,504,historical?288:246)).toBe(historical?"872":"912");
    const [final] = await printedRows(packet.schedule1A,[historical?2:3]);
    expect(cell(final,504,historical?360:234)).toBe("6000");
    expect(cell(final,504,historical?288:174)).toBe("6000");
  }
});
