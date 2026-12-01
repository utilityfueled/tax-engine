// @vitest-environment jsdom
// Spec: spec/federal/guided-input.yaml, standard-deduction-source-facts
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SectionPersonalInfo } from "@/components/guided-interview/section-personal-info";
import { SectionReview } from "@/components/guided-interview/section-review";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyPersonalInfo, parseGuidedFlowState, setInterviewTaxYear, startInterview, updateSectionData, validateSection, type GuidedFlowState, type PersonalInfoData } from "@/lib/guided-interview-flow";
import { completeDependent, completePersonalInfo, completeW2Entry, startCompleteInterview, survivingSpouseChild, survivingSpouseFacts } from "../../guided-interview/complete-facts";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const control = (label: string) => [...container.querySelectorAll("label")]
  .find(element => element.querySelector(".guided-field-label")?.textContent === label)
  ?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");

async function answer(label: string, value: string) {
  const field = control(label);
  if (!field) throw new Error(`Missing field: ${label}`);
  const isSelect = field instanceof HTMLSelectElement;
  const setter = Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(field, value);
    field.dispatchEvent(new Event(isSelect ? "change" : "input", { bubbles: true }));
  });
}

// Spec: spec/federal/guided-input.yaml#dependent-2026-actual-count
async function renderDependentIntake(initial: GuidedFlowState) {
  let latest = initial;
  let mount = 0;
  function Harness({ initialState }: { initialState: GuidedFlowState }) {
    const [state, setState] = useState(initialState);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="single" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  async function reopen(state = latest) {
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    if (!reopened) throw new Error("Expected a valid saved guided return");
    latest = reopened;
    await act(async () => root.render(<Harness key={++mount} initialState={reopened} />));
  }
  await reopen(initial);
  return { state: () => latest, reopen };
}

it("keeps a new 2026 dependent count unknown until actual zero is entered", async () => {
  const intake = await renderDependentIntake(startInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026));
  await answer("First name", "Jordan");
  const fresh = intake.state().sectionData["personal-info"];
  expect(fresh?.dependentCount).toBe("");
  expect(control("Number of dependents")?.value).toBe("");

  // Supply the rest of this synthetic taxpayer's actual facts without answering the count.
  const ready = updateSectionData(intake.state(), "personal-info", {
    ...completePersonalInfo, dependentCount: fresh?.dependentCount ?? "", dependentCountConfirmedForYear: undefined, dependents: fresh?.dependents ?? [],
  });
  await intake.reopen(ready);
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeDefined();
  expect(buildTaxInputFromGuidedData(intake.state())).toBeNull();

  await answer("Number of dependents", "0");
  await intake.reopen();
  expect(intake.state().sectionData["personal-info"]).toMatchObject({ dependentCount: "0", dependents: [] });
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeUndefined();
  expect(buildTaxInputFromGuidedData(intake.state())?.taxpayer.dependents).toEqual([]);
  const nextYear = setInterviewTaxYear(setInterviewTaxYear(intake.state(), 2025), 2026);
  expect(nextYear.sectionData["personal-info"]?.dependentCount).toBe("0");
  expect(validateSection(nextYear, "personal-info").fieldErrors?.dependentCount).toBeDefined();
});

it("requires confirmation of a historical 2026 zero without losing the saved value", async () => {
  const legacy = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null }, 2026);
  const personal = { ...completePersonalInfo };
  delete personal.dependentCountConfirmedForYear;
  legacy.sectionData["personal-info"] = personal;
  legacy.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, sourceTaxYear: "2026", wages: "40000.05" }] };
  const intake = await renderDependentIntake(legacy);
  const review = () => renderToStaticMarkup(<SectionReview state={intake.state()} preview={null} onJumpToSection={() => {}} />);
  expect(control("Number of dependents")?.value).toBe("0");
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeDefined();
  expect(buildTaxInputFromGuidedData(intake.state())).toBeNull();
  expect(buildGuidedW2SourceContext(intake.state())).toBeNull();
  expect(review()).toContain('>Dependents</span><span class="guided-review-value">Needs confirmation</span>');
  const confirmation = [...container.querySelectorAll("button")].find(button => button.textContent === "Confirm no dependents for 2026");
  if (!confirmation) throw new Error("Missing saved dependent count confirmation");
  await act(async () => confirmation.click());
  await intake.reopen();
  expect(intake.state().sectionData["personal-info"]).toMatchObject({ dependentCount: "0", dependents: [], dependentCountConfirmedForYear: 2026 });
  expect(buildTaxInputFromGuidedData(intake.state())?.taxpayer.dependents).toEqual([]);
  expect(buildGuidedW2SourceContext(intake.state())?.w2s[0].wages).toBe("40000.05");
  expect(review()).toContain('>Dependents</span><span class="guided-review-value">None</span>');
  expect(container.textContent).not.toContain("Confirm no dependents for 2026");
  expect(validateSection({ ...legacy, taxYear: 2025 }, "personal-info").fieldErrors?.dependentCount).toBeUndefined();
});

it("retains actual dependent records while the 2026 count is blank", async () => {
  const entered = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  entered.sectionData["personal-info"] = { ...completePersonalInfo, dependentCount: "1", dependentCountConfirmedForYear: undefined, dependents: [completeDependent] };
  const intake = await renderDependentIntake(entered);
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeUndefined();
  await answer("Number of dependents", "");
  await intake.reopen();
  expect(intake.state().sectionData["personal-info"]).toMatchObject({ dependentCount: "", dependents: [completeDependent] });
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeDefined();
  await answer("Number of dependents", "1");
  await intake.reopen();
  expect(intake.state().sectionData["personal-info"]?.dependents).toEqual([completeDependent]);
  expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeUndefined();

  await answer("Number of dependents", "");
  for (const year of [2025, 2026]) {
    await intake.reopen(setInterviewTaxYear(intake.state(), year));
    expect(control("Number of dependents")?.value).toBe("");
    expect(intake.state().sectionData["personal-info"]?.dependents).toMatchObject([{
      firstName: completeDependent.firstName, ssn: completeDependent.ssn, relationship: completeDependent.relationship,
    }]);
    expect(validateSection(intake.state(), "personal-info").fieldErrors?.dependentCount).toBeDefined();
  }
});

it("offers one standard-deduction answer per fact in the full personal section", async () => {
  let latest: PersonalInfoData = { ...emptyPersonalInfo, firstName: "Synthetic" };
  function Harness() {
    const [data, setData] = useState(latest);
    return <SectionPersonalInfo data={data} filingStatus="single" onDataChange={next => { latest = next; setData(next); }} />;
  }
  await act(async () => root.render(<Harness />));
  expect([...container.querySelectorAll("legend")].filter(element => element.textContent === "Standard deduction eligibility")).toHaveLength(1);
  const controls = [...container.querySelectorAll("label")].filter(element => element.querySelector(".guided-field-label")?.textContent === "Were you blind under the IRS standard-deduction definition?");
  expect(controls).toHaveLength(1);
  const select = controls[0].querySelector("select");
  if (!select) throw new Error("Missing blindness answer");
  expect(select.value).toBe("");
  await act(async () => { select.value = "false"; select.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(latest).toMatchObject({ firstName: "Synthetic", standardDeductionFacts: { primaryBlind: false } });
  await act(async () => { select.value = ""; select.dispatchEvent(new Event("change", { bubbles: true })); });
  expect(latest.standardDeductionFacts?.primaryBlind).toBeNull();
});

it("records the two short-period dates and confirms them against the selected return", async () => {
  let latest = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null });
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="single" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  const startLabel = "Short period start date";
  const endLabel = "Short period end date";
  const confirmationLabel = "Do the dates match this taxpayer’s prior return and the approval or applicable automatic approval procedure, with both accounting years using regular month ends?";
  await act(async () => root.render(<Harness />));
  expect(control(startLabel)).toBeUndefined();
  await answer("Is this a short tax year because of an accounting-period change?", "true");
  await answer(startLabel, "2025-11-01");
  expect(control(confirmationLabel)).toBeUndefined();
  await answer(endLabel, "2026-03-31");
  await answer("Source reference", "Local approval file");
  await answer(confirmationLabel, "true");
  const period = () => latest.sectionData["personal-info"]?.standardDeductionFacts?.shortAccountingPeriod;
  expect(period()).toEqual({ startsOn: "2025-11-01", endsOn: "2026-03-31", sourceReference: "Local approval file", sourceFactsConfirmed: true });
  expect(container.textContent).toContain("5 whole months");
  await answer(endLabel, "2026-02-28");
  expect(period()).toMatchObject({ endsOn: "2026-02-28", sourceFactsConfirmed: null });
  expect(control(confirmationLabel)?.value).toBe("");
});

it("records qualifying surviving spouse eligibility from the personal interview", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  latest = updateSectionData(latest, "personal-info", {
    ...latest.sectionData["personal-info"], dependentCount: "1", dependents: [completeDependent],
  });
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  await answer("Can you claim this child as a dependent, and was your home their main home all year, including qualifying temporary absences?", "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  await answer("Months lived with you", "10");
  await answer("Child tax credit (CTC)", "true");
  await answer("Other dependent credit (ODC)", "false");
  await answer("Earned income credit (EIC)", "false");
  const adoptionDate = "Date you legally adopted this child or they were lawfully placed with you for adoption";
  const adoptionConfirmation = "Can you claim this child as a dependent, and was your main home their main home the entire time since that adoption or placement?";
  await answer(adoptionDate, "2026-02-28");
  await answer(adoptionConfirmation, "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  await answer(adoptionDate, "2026-03-01");
  expect(control(adoptionConfirmation)?.value).toBe("");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  const childDeathDate = "Date this child died in 2026, if applicable";
  const lifetimeConfirmation = "Can you claim this child as a dependent, and was your home their main home for the entire time they were alive in 2026?";
  expect(control(lifetimeConfirmation)).toBeUndefined();
  await answer(childDeathDate, "2026-10-31");
  expect(control(adoptionDate)).toBeUndefined();
  await answer(lifetimeConfirmation, "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  await answer(childDeathDate, "2026-10-30");
  expect(control(lifetimeConfirmation)?.value).toBe("");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  await answer(childDeathDate, "");
  await answer("Date of birth", "2026-06-20");
  await answer("Months lived with you", "4");
  expect(control(lifetimeConfirmation)).toBeDefined();
  await answer(adoptionDate, "2026-08-15");
  await answer(adoptionConfirmation, "true");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeUndefined();
  await answer("Date your spouse died", "2025-02-28");
  expect(control("Were you eligible to file a joint return for the year your spouse died?")?.value).toBe("");
});

it("records the unlisted child separately for a qualifying surviving spouse", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  await answer("Unlisted child's first name", "Shay");
  await answer("Unlisted child's last name", "Example");
  await answer("Unlisted child's relationship to you", "stepchild");
  await answer("Was your home this child's main home all year, including qualifying temporary absences?", "true");
  await answer("Could you claim this child as a dependent if they had filed separately?", "true");
  await answer("Did this child file a joint return with their spouse for 2026?", "true");
  const refund = "Was that joint return filed only to recover withheld income tax or estimated payments?";
  await answer(refund, "true");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  await answer(refund, "false");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents).toHaveLength(0);
  await answer("Unlisted child's last name", "Edited");
  expect(control(refund)).toBeUndefined();
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
});

it("records gross income separately for an unlisted child", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  await answer("First name of child with gross income", "Lee");
  await answer("Last name of child with gross income", "Example");
  await answer("Relationship of child with gross income", "stepchild");
  const home = "Was this child's main home your home throughout 2026, including qualifying temporary absences?";
  const otherwise = "Apart from gross income, did this child meet all the qualifying relative tests?";
  const gross = "Child's 2026 gross income for the qualifying relative test";
  await answer(gross, "5299.99");
  await answer(home, "true");
  await answer(otherwise, "true");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  await answer(gross, "5300.00");
  expect(control(otherwise)?.value).toBe("");
  await answer(home, "true");
  await answer(otherwise, "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents).toHaveLength(0);
});

it("records both child-specific exceptions for the same unlisted child", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  await answer("First name of child with both exceptions", "Lee");
  await answer("Last name of child with both exceptions", "Example");
  await answer("Relationship of child with both exceptions", "stepchild");
  await answer("2026 gross income of the child with both exceptions", "5300");
  await answer("Did the child with both exceptions file jointly with their spouse for 2026?", "true");
  const refund = "Was this child's joint return filed only to recover withholding or estimated payments?";
  await answer(refund, "false");
  await answer("Was your home the main home of the child with both exceptions throughout 2026?", "true");
  const otherTests = "Apart from the exceptions above, did this child meet all the dependent tests for a qualifying relative?";
  await answer(otherTests, "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents).toHaveLength(0);
  await answer(refund, "true");
  expect(control(otherTests)?.value).toBe("");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
});

it("confirms one child exception together with the surviving spouse's dependency", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  const claimable = "Could another taxpayer claim you as a dependent for the standard deduction?";
  await answer(claimable, "true");
  await answer("Actual dependent earned-income worksheet amount", "4900");
  await answer("First name of child with gross income", "Lee");
  await answer("Last name of child with gross income", "Example");
  await answer("Relationship of child with gross income", "stepchild");
  await answer("Child's 2026 gross income for the qualifying relative test", "5300");
  await answer("Was this child's main home your home throughout 2026, including qualifying temporary absences?", "true");
  await answer("Apart from the child's gross income and your dependent status, could you claim this child as a qualifying relative?", "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents).toHaveLength(0);
  await answer(claimable, "false");
  await answer(claimable, "true");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
});

it("records the documented live birth of a child without an assigned SSN", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 30, 12));
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  latest = updateSectionData(latest, "personal-info", {
    ...latest.sectionData["personal-info"],
    dependentCount: "1", qualifyingSurvivingSpouse: survivingSpouseFacts,
    dependents: [{ ...survivingSpouseChild, ssn: "", dateOfBirth: "2026-10-01", monthsLivedWithYou: "1",
      qualifiesForCTC: false, qualifiesForODC: false, qualifiesForEIC: false }],
  });
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  const type = "Live-birth record available for this child";
  expect(control(type)).toBeUndefined();
  await answer("Date this child died in 2026, if applicable", "2026-10-06");
  await answer("Can you claim this child as a dependent, and was your home their main home for the entire time they were alive in 2026?", "true");
  await answer(type, "hospital_record");
  await answer("Was this child never assigned a Social Security number?", "true");
  await answer("Does this record show the child was born alive?", "true");
  expect(validateSection(latest, "personal-info").fieldErrors?.["dependent-0-ssn"]).toBeTruthy();
  await answer("Do you have a copy of this record you can attach to the return?", "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents?.[0]?.ssn).toBe("");
  await answer(type, "birth_certificate");
  expect(control("Does this record show the child was born alive?")?.value).toBe("");
  expect(validateSection(latest, "personal-info").fieldErrors?.["dependent-0-ssn"]).toBeTruthy();
});

it("records an unlisted child after confirming the surviving spouse can be claimed", async () => {
  let latest = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
  function Harness() {
    const [state, setState] = useState(latest);
    return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
      latest = updateSectionData(state, "personal-info", next);
      setState(latest);
    }} />;
  }
  await act(async () => root.render(<Harness />));
  await answer("Date your spouse died", "2024-02-29");
  await answer("Were you eligible to file a joint return for the year your spouse died?", "true");
  await answer("Did you remarry by the end of 2026?", "false");
  await answer("Total eligible costs of keeping up your home in 2026", "200.02");
  await answer("Eligible home costs you paid in 2026", "100.02");
  const name = "First name of child you could otherwise claim";
  const claimable = "Could another taxpayer claim you as a dependent for the standard deduction?";
  expect(control(name)).toBeUndefined();
  await answer(claimable, "true");
  await answer("Actual dependent earned-income worksheet amount", "4900");
  await answer(name, "Bea");
  await answer("Last name of child you could otherwise claim", "Example");
  await answer("Relationship of child you could otherwise claim", "child");
  await answer("Was your home this child's main home throughout 2026, including qualifying temporary absences?", "true");
  await answer("Could you claim this child if nobody could claim you as a dependent?", "true");
  expect(validateSection(latest, "personal-info").status).toBe("complete");
  expect(latest.sectionData["personal-info"]?.dependents).toHaveLength(0);
  await answer(claimable, "false");
  expect(control(name)).toBeUndefined();
  await answer(claimable, "true");
  expect(control(name)?.value).toBe("");
  expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
});

it("records the residence exception for a listed child still missing at year end", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    const starting = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
    let latest = updateSectionData(starting, "personal-info", {
      ...starting.sectionData["personal-info"], dependentCount: "1", qualifyingSurvivingSpouse: survivingSpouseFacts,
      dependents: [{ ...survivingSpouseChild, confirmedSurvivingSpouseChild: undefined, monthsLivedWithYou: "0" }],
    });
    function Harness() {
      const [state, setState] = useState(latest);
      return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
        latest = updateSectionData(state, "personal-info", next);
        setState(latest);
      }} />;
    }
    await act(async () => root.render(<Harness />));
    const date = "Date this child was kidnapped";
    const missing = "Was this child still missing at the end of 2026, with no determination of death?";
    expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
    await answer(date, "2019-06-21");
    await answer("Do law enforcement authorities presume someone outside your family and the child's family kidnapped the child?", "true");
    await answer("In the year of the kidnapping, did the child share your main home for more than half the time before the kidnapping?", "true");
    await answer(missing, "true");
    await answer("Could you have claimed this child and filed as a surviving spouse if they had not been kidnapped?", "true");
    expect(validateSection(latest, "personal-info").status).toBe("complete");
    await answer(date, "2019-07-02");
    expect(control(missing)?.value).toBe("");
    expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

it("switches to the post-return residence question when a listed child returns", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    const starting = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null }, 2026);
    let latest = updateSectionData(starting, "personal-info", {
      ...starting.sectionData["personal-info"], dependentCount: "1", qualifyingSurvivingSpouse: survivingSpouseFacts,
      dependents: [{ ...survivingSpouseChild, confirmedSurvivingSpouseChild: undefined, monthsLivedWithYou: "6" }],
    });
    function Harness() {
      const [state, setState] = useState(latest);
      return <SectionPersonalInfo data={state.sectionData["personal-info"]} filingStatus="qss" taxYear={state.taxYear} onDataChange={next => {
        latest = updateSectionData(state, "personal-info", next);
        setState(latest);
      }} />;
    }
    await act(async () => root.render(<Harness />));
    const missing = "Was this child still missing at the end of 2026, with no determination of death?";
    const returned = "Date this child returned in 2026, if applicable";
    const postReturn = "After the date the child returned, did the child share your main home for more than half the rest of 2026?";
    await answer("Date this child was kidnapped", "2019-06-21");
    expect(control(missing)).toBeTruthy();
    await answer(returned, "2026-07-01");
    expect(control(missing)).toBeUndefined();
    await answer("Do law enforcement authorities presume someone outside your family and the child's family kidnapped the child?", "true");
    await answer("In the year of the kidnapping, did the child share your main home for more than half the time before the kidnapping?", "true");
    await answer("Could you have claimed this child and filed as a surviving spouse if they had not been kidnapped?", "true");
    expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
    await answer(postReturn, "true");
    expect(validateSection(latest, "personal-info").status).toBe("complete");
    await answer(returned, "2026-07-02");
    expect(control(postReturn)?.value).toBe("");
    expect(validateSection(latest, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});
