// @vitest-environment jsdom
// Spec: state/pa-2026-married-ordinary-draft.yaml#guided-joint-wage-draft
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidedInterviewShell } from "@/components/guided-interview/guided-interview-shell";
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { required } from "../../fixtures/guided-pa-ordinary-panels";
import { stateOriginalsReviewWorkspace } from "../../fixtures/guided-state-originals";
import { pa2026MarriedOrdinaryDraftFixture } from "../../fixtures/pa-2026-married-ordinary-draft";
import { completeW2Entry, startCompleteInterview } from "../../guided-interview/complete-facts";
import { mountGuidedPanel } from "./guided-panel-dom";

const scrollTo = HTMLElement.prototype.scrollTo;
const confirm = "Confirm actual married PA household sources after the last edit";
const review = "Review 2026 Pennsylvania joint wage draft";
const region = '[aria-label="2026 Pennsylvania joint wage draft review"]';
const householdStatus = '[aria-label="Married Pennsylvania household sources"] [role="status"]';
const reviewedOn = new Date(2027, 2, 2, 12);
const box1Taxability = (index: number) => `Wage ${index} all federal Box 1 wages are taxable`;
const noWages = "Spouse with no wages or payroll in 2026";
const taxForgivenessResidence = "Neither spouse spent half the year or more in a government prison, federal or state hospital, or government residential school";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(reviewedOn);
  vi.stubGlobal("scrollTo", () => {});
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollTo = scrollTo;
});

function savedInterview(withholding = ["1600", "1600"], wages = ["50000", "50000"]) {
  const packet = pa2026MarriedOrdinaryDraftFixture({ wages, withholding, children: 0 });
  packet.sources.dispositions = [];
  const { primary, spouse, address } = packet.input.taxpayer;
  const state = startCompleteInterview({ filingStatus: "mfj", stateCode: "PA", incomeTypes: ["w2-wages"], lifeEvents: [] }, 2026);
  const personal = required(state.sectionData["personal-info"]);
  Object.assign(personal, primary, { addressLine1: address.street, city: address.city, state: address.state, zip: address.zip });
  Object.assign(required(personal.spouse), required(spouse));
  delete personal.childTaxCredit;
  state.sectionData["income-w2"] = { entries: packet.input.w2s.map(w2 => ({
    ...completeW2Entry, accountHolder: w2.accountHolder, sourceTaxYear: "2026", employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, allocatedTips: w2.allocatedTips, socialSecurityWages: w2.socialSecurityWages,
    socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
    stateTaxReporting: "single", state: "PA", stateWages: w2.stateWages, stateWithheld: w2.stateTaxWithheld,
    localWages: "0", localTaxWithheld: "0", localityName: "",
  })) };
  state.sectionData["state-return"] = {
    stateEstimatedPayments: [], additionalStateWithholding: "",
    paMarriedOrdinarySources: { ...packet.sources, sourceFactsConfirmed: null },
  };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === "state-return");
  state.completedSections = route.slice(0, state.currentSectionIndex + 1).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = "fictional-pa-2026-joint-wage-draft";
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  return {
    reopen: (resumeSectionId: "state-return" | "income-w2" = "state-return") =>
      mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId={resumeSectionId} />),
    saved: () => required(loadGuidedFlowState(window.localStorage, workspace.id)),
  };
}

it("confirms and reopens a Pennsylvania joint wage draft, then holds it after a spouse W-2 edit", async () => {
  const { reopen, saved } = savedInterview();
  const check = async (dom: Awaited<ReturnType<typeof reopen>>, withholding: string, overpayment: string) => {
    await dom.click(review);
    const output = required(dom.container.querySelector(region));
    expect(output.textContent).toContain("Experimental state-only draft");
    expect(output.textContent).toContain("Pennsylvania taxable income$100,000");
    expect(output.textContent).toContain("Pennsylvania income tax$3,070");
    expect(output.textContent).toContain("Pennsylvania withholding" + withholding);
    expect(output.textContent).toContain("Calculated overpayment" + overpayment);
    expect(output.textContent).toContain("Joint wages rule out the federal earned income credit and the Working Pennsylvanians Tax Credit.");
    expect(output.textContent).toContain("The 2026 Pennsylvania return requires final state forms.");
    expect(computeGuidedPreviewOutcome(saved()).metrics).toBeNull();
  };

  const entered = await reopen();
  try {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    await entered.click(confirm);
    expect(entered.container.querySelector(householdStatus)?.textContent).toContain("an actual observation covering the end of 2026");
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources?.sourceFactsConfirmed).toBeNull();
    vi.setSystemTime(reviewedOn);

    await entered.change("Wage 2 actual owner", "primary");
    await entered.click(confirm);
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources?.sourceFactsConfirmed).toBeNull();
    await entered.change("Wage 2 actual owner", "spouse");
    await entered.change(box1Taxability(1), "all-taxable");
    await entered.change(box1Taxability(2), "all-taxable");
    await entered.click(confirm);
    expect(entered.container.querySelector(householdStatus)?.textContent).toContain("confirmed for the experimental 2026 Pennsylvania draft");
    const confirmed = saved().sectionData["state-return"]?.paMarriedOrdinarySources;
    expect(confirmed?.sourceFactsConfirmed).toBe(true);
    expect(confirmed?.wages.map(w2 => w2.accountHolder)).toEqual(["primary", "spouse"]);
    expect(confirmed?.dispositions).toEqual([]);
    await check(entered, "$3,200", "$130");
  } finally { await entered.dispose(); }

  const reopened = await reopen();
  try { await check(reopened, "$3,200", "$130"); }
  finally { await reopened.dispose(); }

  const income = await reopen("income-w2");
  try { await income.change("Box 17 — State tax withheld", "1601", 1); }
  finally { await income.dispose(); }
  expect(saved().sectionData["income-w2"]?.entries.map(w2 => w2.stateWithheld)).toEqual(["1600", "1601"]);

  const held = await reopen();
  try {
    await held.click(review);
    const output = required(held.container.querySelector(region));
    expect(output.querySelector("dl")).toBeNull();
    expect(output.querySelector('[role="status"]')?.textContent).toMatch(/confirm/i);
    await held.click(confirm);
    expect(output.textContent).toContain("Overpayment before the Working Pennsylvanians Tax Credit$131");
    await held.change(box1Taxability(2), "all-taxable");
    await held.click(confirm);
    const confirmed = saved().sectionData["state-return"]?.paMarriedOrdinarySources;
    expect(confirmed?.sourceFactsConfirmed).toBe(true);
    expect(confirmed?.dispositions).toEqual([]);
    expect(output.textContent).toContain("Pennsylvania withholding$3,201");
    expect(output.textContent).toContain("Calculated overpayment$131");
  } finally { await held.dispose(); }
}, 30_000);

it("shows a Pennsylvania joint wage balance before the couple chooses an expected payment", async () => {
  const { reopen, saved } = savedInterview(["1535", "1500"]);
  const dom = await reopen();
  try {
    await dom.change(box1Taxability(1), "all-taxable");
    await dom.change(box1Taxability(2), "all-taxable");
    await dom.click(confirm);
    await dom.click(review);
    const output = required(dom.container.querySelector(region));
    expect(output.textContent).toContain("Pennsylvania income tax$3,070");
    expect(output.textContent).toContain("Pennsylvania withholding$3,035");
    expect(output.textContent).toContain("Calculated balance due$35");
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources?.dispositions).toEqual([]);
  } finally { await dom.dispose(); }
});

it("requires and reopens an explicit zero-wage spouse in the joint Pennsylvania estimate", async () => {
  const { reopen, saved } = savedInterview(["433.63"], ["14124.60"]);
  const entered = await reopen();
  try {
    await entered.click(confirm);
    expect(entered.container.querySelector(householdStatus)?.textContent).toMatch(/confirm which spouse had no wages/i);
    await entered.change(noWages, "primary");
    await entered.click(confirm);
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources?.sourceFactsConfirmed).toBeNull();
    await entered.change(noWages, "spouse");
    await entered.click(confirm);
    expect(entered.container.querySelector(householdStatus)?.textContent).toMatch(/tax forgiveness residence condition/i);
    await entered.change(taxForgivenessResidence, "true");
    await entered.click(confirm);
    expect(entered.container.querySelector(householdStatus)?.textContent).toContain("confirmed for the experimental 2026 Pennsylvania draft");
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources).toMatchObject({
      ownerWithNoWages: "spouse", neitherSpouseInstitutionalHalfYearConfirmed: true, sourceFactsConfirmed: true, dispositions: [],
    });
  } finally { await entered.dispose(); }

  const reopened = await reopen();
  try {
    await reopened.click(review);
    const output = required(reopened.container.querySelector(region));
    expect(output.textContent).toContain("Pennsylvania taxable income$14,125");
    expect(output.textContent).toContain("Pennsylvania Tax Forgiveness$217");
    expect(output.textContent).toContain("Pennsylvania income tax$217");
    expect(output.textContent).toContain("Pennsylvania withholding$434");
    expect(output.textContent).toContain("Overpayment before the Working Pennsylvanians Tax Credit$217");
    expect(computeGuidedPreviewOutcome(saved()).metrics).toBeNull();
    await reopened.change(noWages, "");
    expect(output.querySelector("dl")).toBeNull();
    expect(saved().sectionData["state-return"]?.paMarriedOrdinarySources?.sourceFactsConfirmed).toBeNull();
  } finally { await reopened.dispose(); }
}, 30_000);

it("keeps the Pennsylvania joint wage credit pending below the exact federal phaseout", async () => {
  const { reopen } = savedInterview(["1100", "1100"], ["35000", "35243.99"]);
  const dom = await reopen();
  try {
    await dom.change(box1Taxability(1), "all-taxable");
    await dom.change(box1Taxability(2), "all-taxable");
    await dom.click(confirm);
    await dom.click(review);
    const output = required(dom.container.querySelector(region));
    expect(output.textContent).toContain("The Working Pennsylvanians Tax Credit is pending the federal earned income credit calculation.");
    expect(output.textContent).toContain("Overpayment before the Working Pennsylvanians Tax Credit");
    expect(output.textContent).not.toContain("Joint wages rule out");
  } finally { await dom.dispose(); }
});
