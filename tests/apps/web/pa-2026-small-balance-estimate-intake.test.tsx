// @vitest-environment jsdom
// Spec: state/pa-2026-small-balance-estimate-intake.yaml#guided-estimate-determination-periods
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidedInterviewShell } from "@/components/guided-interview/guided-interview-shell";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { pa2026SmallBalanceGuidedWorkspace } from "../../fixtures/pa-2026-small-balance-guided";
import { required } from "../../fixtures/guided-pa-ordinary-panels";
import { mountGuidedPanel } from "./guided-panel-dom";

const periodEnds = ["2026-04-01", "2026-06-01", "2026-09-01", "2026-12-31"];
const dates = ["2026-03-31", "2026-05-29", "2026-08-31", "2026-12-30"];
const positiveDate = new Date(2027, 3, 16, 12);
const originalElementScrollTo = HTMLElement.prototype.scrollTo;
const addReview = "Add 2026 Pennsylvania estimate review";
const confirmReview = "Confirm four Pennsylvania estimate records";
const confirmCompletion = "Confirm actual PA completion sources after the last edit";
const completeReview = "All four estimate periods and changes reviewed";
const label = (end: string, fact: string) => `Period ending ${end} ${fact}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(positiveDate);
  vi.stubGlobal("scrollTo", () => {});
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollTo = originalElementScrollTo;
});

type Fixture = ReturnType<typeof pa2026SmallBalanceGuidedWorkspace>;
function open({ workspace }: Fixture) {
  return mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
}
function save({ workspace, flow }: Fixture) {
  expect(saveGuidedFlowState(window.localStorage, workspace.id, flow)).toBe(true);
}
function current({ workspace }: Fixture) {
  return required(loadGuidedFlowState(window.localStorage, workspace.id));
}
function sources(fixture: Fixture) {
  return required(current(fixture).sectionData["state-return"]?.paOrdinaryReturnCompletionSources);
}
function amount(dom: Awaited<ReturnType<typeof open>>, title: string) {
  const section = required(dom.container.querySelector('[aria-label="2026 Pennsylvania draft review"]'));
  return [...section.querySelectorAll("dt")].find(row => row.textContent === title)?.nextElementSibling?.textContent;
}
async function enterRecords(dom: Awaited<ReturnType<typeof open>>, residency: "part_year" | "nonresident") {
  await dom.click(addReview);
  for (const [index, end] of periodEnds.entries()) {
    await dom.change(label(end, "original reference"), `Fictional work schedule ${index + 1}`);
    await dom.change(label(end, "original date"), dates[index]);
    await dom.change(label(end, "maximum expected PA-taxable wages"), residency === "part_year" && index < 2 ? "0" : "9000");
  }
  await dom.change(completeReview, "true");
}

it.each(["nonresident", "part_year"] as const)("confirms four actual estimate records through saved Pennsylvania completion and reopens the reconciled wage draft (%s)", async residency => {
  const fixture = pa2026SmallBalanceGuidedWorkspace(residency);
  save(fixture);
  const dom = await open(fixture);
  try {
    await dom.click("Review 2026 Pennsylvania draft");
    expect(amount(dom, "Pennsylvania income tax")).toBeUndefined();
    await enterRecords(dom, residency);
    expect(sources(fixture).estimatedTaxReview2026).toBeUndefined();
    await dom.click(confirmCompletion);
    expect(sources(fixture).sourceFactsConfirmed).toBeNull();
    await dom.click(confirmReview);
    expect(sources(fixture).sourceFactsConfirmed).toBeNull();
    await dom.click(confirmCompletion);
    expect(sources(fixture).estimatedTaxReview2026?.periods.map(row => row.throughDate)).toEqual(periodEnds);
    expect(sources(fixture).estimatedTaxReview2026?.periods[0].maximumExpectedPATaxableWages).toBe(residency === "part_year" ? "0" : "9000");
    expect(amount(dom, "Pennsylvania income tax")).toBe("$276");
    expect(amount(dom, "Recorded remaining-tax payment")).toBe("$276");
    expect(amount(dom, "Balance after recorded payment")).toBe("$0");
    expect(computeGuidedPreviewOutcome(current(fixture)).metrics).toBeNull();
  } finally {
    await dom.dispose();
  }
  const reopened = await open(fixture);
  try {
    await reopened.click("Review 2026 Pennsylvania draft");
    expect(amount(reopened, "Recorded remaining-tax payment")).toBe("$276");
    expect(reopened.control(label(periodEnds[0], "original date")).value).toBe(dates[0]);
    await reopened.change(label(periodEnds[0], "original reference"), "Fictional corrected schedule");
    await reopened.click(confirmCompletion);
    expect(amount(reopened, "Recorded remaining-tax payment")).toBeUndefined();
    expect(sources(fixture).estimatedTaxReview2026).toBeUndefined();
    await reopened.click(confirmReview);
    await reopened.click(confirmCompletion);
    expect(amount(reopened, "Recorded remaining-tax payment")).toBe("$276");
  } finally {
    await reopened.dispose();
  }
});

it("holds incomplete, late or stale estimate originals through saved Pennsylvania completion", async () => {
  const fixture = pa2026SmallBalanceGuidedWorkspace("nonresident");
  save(fixture);
  const dom = await open(fixture);
  try {
    await enterRecords(dom, "nonresident");
    await dom.change(completeReview, "false");
    await dom.click(confirmReview);
    expect(dom.container.textContent).toContain("Confirm that all four estimate periods and changes were reviewed");
    await dom.change(completeReview, "true");
    await dom.change(label(periodEnds[0], "original reference"), "   ");
    await dom.click(confirmReview);
    expect(dom.container.textContent).toContain("Enter the original reference");
    await dom.change(label(periodEnds[0], "original reference"), "Fictional work schedule 1");
    await dom.change(label(periodEnds[0], "original date"), "2026-04-02");
    await dom.click(confirmReview);
    expect(dom.container.textContent).toContain("no later than");
    await dom.change(label(periodEnds[0], "original date"), dates[0]);
    await dom.change(label(periodEnds[0], "maximum expected PA-taxable wages"), "");
    await dom.click(confirmReview);
    expect(dom.container.textContent).toContain("Enter the maximum expected PA-taxable wages");
    expect(sources(fixture).estimatedTaxReview2026).toBeUndefined();
    await dom.change(label(periodEnds[0], "maximum expected PA-taxable wages"), "9000");
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    await dom.click(confirmReview);
    expect(dom.container.textContent).toContain("after the end of 2026");
    vi.setSystemTime(positiveDate);
    await dom.click(confirmReview);
    await dom.click(confirmCompletion);
  } finally {
    await dom.dispose();
  }
  const saved = current(fixture);
  for (const replaced of ["packet reference", "draft date"]) {
    const flow = structuredClone(saved);
    const completion = required(flow.sectionData["state-return"]?.paOrdinaryReturnCompletionSources);
    if (replaced === "packet reference") {
      required(completion.estimatedTaxReview2026).periods[0].sourceReference = "Fictional replacement bypassed confirmation";
    } else {
      required(completion.estimatedTaxReviewDraft2026).periods[0].recordDate = "2026-03-30";
    }
    save({ ...fixture, flow });
    const reopened = await open(fixture);
    try {
      await reopened.click("Review 2026 Pennsylvania draft");
      await reopened.click(confirmCompletion);
      expect(reopened.container.textContent).toContain("reconfirm the four estimate records");
      expect(amount(reopened, "Pennsylvania income tax")).toBeUndefined();
      expect(reopened.control(label(periodEnds[0], "original reference")).value).toBe("Fictional work schedule 1");
    } finally {
      await reopened.dispose();
    }
  }
});
