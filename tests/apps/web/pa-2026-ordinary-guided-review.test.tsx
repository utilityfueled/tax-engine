// @vitest-environment jsdom
// Spec: state/pa-2026-ordinary-draft.yaml#guided-state-only-review
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidedInterviewShell } from "@/components/guided-interview/guided-interview-shell";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import {
  buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState, startInterview,
} from "@/lib/guided-interview-flow";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { TaxYearInputSchema } from "@/models/inputs";
import { stateOriginalsReviewWorkspace } from "../../fixtures/guided-state-originals";
import { pa2026OrdinaryDraftFixture } from "../../fixtures/pa-2026-ordinary-draft";
import { completePersonalInfo, completeW2Entry } from "../../guided-interview/complete-facts";
import { required } from "../../fixtures/guided-pa-ordinary-panels";
import { mountGuidedPanel } from "./guided-panel-dom";

const reviewedOn = new Date(2027, 1, 1, 12);
const region = '[aria-label="2026 Pennsylvania draft review"]';
const originalElementScrollTo = HTMLElement.prototype.scrollTo;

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
  HTMLElement.prototype.scrollTo = originalElementScrollTo;
});

function workspaceFixture(status: "resident" | "part_year" | "nonresident", observedOn = "2027-01-01") {
  const fixture = pa2026OrdinaryDraftFixture(status);
  const original = fixture.input.w2s[0];
  const person = fixture.input.taxpayer.primary;
  const state = startInterview({ filingStatus: "single", stateCode: "PA", incomeTypes: ["w2-wages"], lifeEvents: [] }, 2026);
  state.sectionData["personal-info"] = {
    ...structuredClone(completePersonalInfo),
    firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth ?? "",
    dependentCount: "0", dependentCountConfirmedForYear: 2026, dependents: [],
    stateResidency: status === "resident" ? "full-year" : status === "part_year" ? "part-year" : "nonresident",
    addressLine1: "10 Fictional Way", city: "Albany", state: "NY", zip: "12201",
  };
  state.sectionData["income-w2"] = { entries: [{
    ...structuredClone(completeW2Entry), sourceTaxYear: "2026",
    employerName: original.employer.name, employerEin: original.employer.ein,
    wages: original.wages, federalWithheld: original.federalWithheld,
    socialSecurityWages: original.socialSecurityWages, socialSecurityWithheld: original.socialSecurityWithheld,
    medicareWages: original.medicareWages, medicareWithheld: original.medicareWithheld,
    stateTaxReporting: "single", state: "PA", stateWages: original.stateWages,
    stateWithheld: original.stateTaxWithheld, localWages: "0", localTaxWithheld: "0", localityName: "",
  }] };
  const originalInput = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const input = { ...originalInput, paResidencySources: confirmGuidedPAResidencySources(originalInput, fixture.input.paResidencySources) };
  fixture.facts.timing.asOfDate = observedOn;
  fixture.sources.otherStateTaxes.jurisdictions[0].completeThroughDate = observedOn;
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(input, fixture.facts);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(input, fixture.sources, paOrdinaryReturnFacts);
  const data = {
    stateEstimatedPayments: [], additionalStateWithholding: "",
    paResidencySources: input.paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources,
  };
  state.sectionData["state-return"] = data;
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === "state-return");
  expect(state.currentSectionIndex).toBeGreaterThan(0);
  state.completedSections = route.slice(0, state.currentSectionIndex + 1).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = "fictional-pa-2026-" + status;
  workspace.seededReturn.taxYearHints = [2026];
  return { workspace, state, data };
}

async function startSaved(fixture: ReturnType<typeof workspaceFixture>) {
  expect(saveGuidedFlowState(window.localStorage, fixture.workspace.id, fixture.state)).toBe(true);
  return openSaved(fixture);
}

function openSaved(fixture: ReturnType<typeof workspaceFixture>) {
  return mountGuidedPanel(<GuidedInterviewShell workspace={fixture.workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
}

function draftSection(dom: Awaited<ReturnType<typeof startSaved>>) {
  return required(dom.container.querySelector(region));
}

function amount(dom: Awaited<ReturnType<typeof startSaved>>, label: string) {
  const term = [...draftSection(dom).querySelectorAll("dt")].find(row => row.textContent === label);
  return term?.nextElementSibling?.textContent;
}

it.each([
  ["resident", "Full-year resident", "$75,000", "$2,303"],
  ["part_year", "Part-year resident", "$39,000", "$1,197"],
  ["nonresident", "Nonresident", "$9,000", "$276"],
] as const)("reviews and reopens actual 2026 Pennsylvania %s wages", async (status, residence, taxable, tax) => {
  const fixture = workspaceFixture(status);
  const dom = await startSaved(fixture);
  try {
    expect(computeGuidedPreviewOutcome(fixture.state).metrics).toBeNull();
    await dom.click("Review 2026 Pennsylvania draft");
    expect(draftSection(dom).textContent).toContain("Private state-only review");
    expect(draftSection(dom).textContent).toContain("Full federal calculation, prepared PDFs and filing are unavailable");
    expect(amount(dom, "Pennsylvania residency")).toBe(residence);
    expect(amount(dom, "Source observation date")).toBe("2027-01-01");
    expect(amount(dom, "Pennsylvania taxable income")).toBe(taxable);
    expect(amount(dom, "Worldwide Schedule SP income")).toBe("$75,000");
    expect(amount(dom, "Pennsylvania income tax")).toBe(tax);
    expect(amount(dom, "Pennsylvania withholding")).toBe(tax);
    expect(amount(dom, "Calculated overpayment")).toBe("$0");
    expect(amount(dom, "Calculated balance due")).toBe("$0");

    await dom.change("PA completion original source reference", "Fictional corrected completion reference");
    const changed = required(loadGuidedFlowState(window.localStorage, fixture.workspace.id));
    expect(changed.sectionData["state-return"]?.paOrdinaryReturnCompletionSources?.sourceFactsConfirmed).toBeNull();
    expect(amount(dom, "Pennsylvania income tax")).toBeUndefined();
    await dom.click("Confirm actual PA completion sources after the last edit");
    expect(amount(dom, "Pennsylvania income tax")).toBe(tax);
    const saved = required(loadGuidedFlowState(window.localStorage, fixture.workspace.id));
    expect(computeGuidedPreviewOutcome(saved).metrics).toBeNull();
    expect(saved.sectionData["state-return"]?.paOrdinaryReturnCompletionSources?.sourceReference).toBe("Fictional corrected completion reference");
  } finally {
    await dom.dispose();
  }

  const reopened = await openSaved(fixture);
  try {
    await reopened.click("Review 2026 Pennsylvania draft");
    expect(amount(reopened, "Pennsylvania income tax")).toBe(tax);
  } finally {
    await reopened.dispose();
  }
});

it.each([
  ["future year-end observation", "observation", new Date(2026, 11, 31, 12)],
  ["future account observation", "observation", new Date(2027, 0, 1, 12)],
  ["saved estimate without its receipt", "saved state estimated payment", reviewedOn],
  ["unreconciled saved withholding", "saved Pennsylvania payment", reviewedOn],
  ["stale original wage", "confirmed Pennsylvania", reviewedOn],
  ["defaulted zero dependent count", "confirmed Pennsylvania", reviewedOn],
] as const)("withholds Pennsylvania draft amounts for %s", async (issue, reason, clock) => {
  const fixture = workspaceFixture("part_year", issue === "future account observation" ? "2027-01-02" : undefined);
  const data = required(fixture.state.sectionData["state-return"]);
  if (issue === "saved estimate without its receipt") {
    data.stateEstimatedPayments = [{ state: "PA", amount: "15", date: "2026-09-15" }];
  }
  if (issue === "unreconciled saved withholding") data.additionalStateWithholding = "15";
  if (issue === "stale original wage") required(fixture.state.sectionData["income-w2"]?.entries[0]).wages = "75001";
  if (issue === "defaulted zero dependent count") delete required(fixture.state.sectionData["personal-info"]).dependentCountConfirmedForYear;
  vi.setSystemTime(clock);
  const dom = await startSaved(fixture);
  try {
    await dom.click("Review 2026 Pennsylvania draft");
    expect(draftSection(dom).textContent).toContain(reason);
    expect(amount(dom, "Pennsylvania income tax")).toBeUndefined();
    expect(computeGuidedPreviewOutcome(fixture.state).metrics).toBeNull();
  } finally {
    await dom.dispose();
  }
});
