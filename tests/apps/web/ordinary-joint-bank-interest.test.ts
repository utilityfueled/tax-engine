import {expect,it} from "vitest";
import {calculateGuidedJointReturn,confirmJointWagePaperDraft,prepareGuidedJointWageReturn} from "@/lib/guided-joint-wage-paper";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {calculateJointWagesWithBankInterest,digestJointBankInterestSources} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {jointBankInterestInterview,ordinaryJointBankInterest} from "../../fixtures/ordinary-joint-bank-interest";

it("reopens two spouses' wages and one spouse's original bank interest without double counting",()=>{
  for (const year of [2025,2026] as const) for (const owner of ["primary","spouse"] as const) {
    const {state,draft}=jointBankInterestInterview(year,{owner});
    state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
    const reopened=parseGuidedFlowState(JSON.stringify(state));
    if (!reopened) throw new Error("Missing joint interview");
    const candidate=prepareGuidedJointWageReturn(reopened);
    if (!candidate) throw new Error("Missing sources after reopening");
    expect(candidate).toMatchObject({sources:{bankInterest:{accountHolder:owner,interestIncome:"1700.50"},
      scheduleBPartThree:{hasForeignAccounts:false,hasForeignTrust:false}},workpaper:{jointWagesAndInterestOnlyConfirmed:true,
      originalInterest:{recipientLastFour:owner==="spouse"?"7888":"3333"}},paper:{originalW2s:[{employeeSsn:"111223333"},{employeeSsn:"234567888"}]}});
    const result=calculateGuidedJointReturn(candidate.sources,candidate.workpaper,"2026-12-02");
    expect(result.lines).toMatchObject({"1a":"70000","2b":"1701","9":"71701","15":year===2025?"40201":"39501","25a":"4000",
      "16":year===2025?"4350":"4247","37":year===2025?"350":"247"});
    const original=reopened.sectionData["income-w2"]?.entries[1];
    if (!original) throw new Error("Missing spouse's wage");
    original.wages="35500";
    expect(prepareGuidedJointWageReturn(reopened)).toBeNull();
  }
});

it("requires the actual bank recipient, separate originals and annual Schedule B answers",()=>{
  for (const [interest,required] of [["1500",false],["1500.01",true]] as const) {
    const {state,draft}=jointBankInterestInterview(2025,{interest});
    for (const changes of [{bankStatementReference:draft.secondW2.sourceReference},{bankRecipientLastFour:"3333"}, {bankRecipientName:"Jordan Example"},
      {jointWagesAndInterestOnlyConfirmed:false},{noOtherScheduleBTriggersConfirmed:false}]) {
      expect(()=>confirmJointWagePaperDraft(state,{...draft,jointWages:{...draft.jointWages,...changes}})).toThrow();
    }
    state.sectionData.review={};
    if (required) expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow();
    state.sectionData.review={scheduleBPartThreeByYear:{2025:{hasForeignAccounts:false,hasForeignTrust:false}}};
    state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
    const candidate=prepareGuidedJointWageReturn(state);
    expect(Boolean(candidate && "scheduleBPartThree" in candidate.sources)).toBe(required);
    const entries=state.sectionData["income-investments"]?.interestEntries;
    if (!entries) throw new Error("Missing original bank record");
    entries[0].taxExemptInterest="50";
    expect(prepareGuidedJointWageReturn(state)).toBeNull();
    expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow();
  }
});

it("rechecks the selected bank owner and each original wage statement on the calculation boundary",()=>{
  const current=ordinaryJointBankInterest(2025);
  if (!("bankInterest" in current.sources) || !current.sources.bankInterest || !("originalInterest" in current.workpaper) || !current.workpaper.originalInterest) {
    throw new Error("Missing bank original");
  }
  const bank=current.sources.bankInterest;
  const proof=current.workpaper.originalInterest;
  for (const payerTin of ["00-0000000", "000000000"]) {
    expect(() => digestJointBankInterestSources({
      ...current.sources, bankInterest: { ...bank, payerTin },
    })).toThrow();
  }
  expect(()=>calculateJointWagesWithBankInterest(current.sources,{...current.workpaper,
    originalInterest:{...proof,recipientName:"Casey J. River"}},"2026-12-02")).not.toThrow();
  for (const patch of [{sourceReference:current.workpaper.originalW2s[0].sourceReference},
    {recipientLastFour:"3333"}, {recipientName:"Jordan Example"}, {record:{...bank, interestIncome:"1700.49"}}]) {
    expect(()=>calculateJointWagesWithBankInterest(current.sources,{...current.workpaper,originalInterest:{...proof,...patch}},"2026-12-02")).toThrow();
  }
  for (const patch of [{accountHolder:"primary"}, {taxYear:2026}]) {
    const updated={...current.sources,bankInterest:{...bank,...patch}};
    expect(()=>calculateJointWagesWithBankInterest(updated,{...current.workpaper,canonicalInputSha256:digestJointBankInterestSources(updated),
      originalInterest:{...proof, record:updated.bankInterest}},"2026-12-02")).toThrow();
  }
  for (const index of [0,1]) {
    const originalW2s=current.workpaper.originalW2s.map((w,i)=>i===index?{...w,record:{...w.record,wages:"35100.00"}}:w);
    expect(()=>calculateJointWagesWithBankInterest(current.sources,{...current.workpaper,originalW2s},"2026-12-02")).toThrow();
  }
});

it("uses unrounded savings interest for the one-earner joint Schedule B threshold", () => {
  for (const [interest, required] of [["1500.00", false], ["1500.01", true]] as const) {
    const { state, draft } = jointBankInterestInterview(2026, { interest, owner: "primary" });
    state.sectionData["income-w2"]!.entries.pop();
    const one = { ...draft, secondW2: undefined, jointWages: { ...draft.jointWages,
      spouseWithoutWages: "spouse" as const, spouseWithoutWagesIncome: "none" as const } };
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, one);
    const current = prepareGuidedJointWageReturn(state);
    if (!current) throw new Error("Missing confirmed savings statement");
    expect(Boolean("scheduleBPartThree" in current.sources && current.sources.scheduleBPartThree)).toBe(required);
    expect(calculateJointWagesWithBankInterest(current.sources,current.workpaper,"2026-12-03").lines["2b"]).toBe("1500");
    expect(() => calculateJointWagesWithBankInterest(current.sources,
      { ...current.workpaper, spouseWithoutWagesIncome: "savings-interest" },"2026-12-03")).toThrow(/no wages/);
  }
  const two = ordinaryJointBankInterest(2026);
  expect(() => calculateJointWagesWithBankInterest(two.sources,
    { ...two.workpaper, spouseWithoutWages: "primary", spouseWithoutWagesIncome: "none" },"2026-12-03")).toThrow(/no wages/);
});
