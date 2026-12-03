// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-social-security-only-refund.yaml#private-saved-ssa-1099-and-first-original-return. */
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { PrivateSocialSecurityOnlyPaperCopy } from "@/components/private-social-security-only-paper-copy";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

const paper = vi.hoisted(() => ({ confirmation: "current SSA digest", prepare: vi.fn() }));
vi.mock("@/lib/saved-social-security-only-paper", () => ({
  prepareSavedSocialSecurityOnlyPaper: paper.prepare,
  readConfirmedSocialSecurityOnlyPaper: () => ({
    confirmation: paper.confirmation,
    result: { form1040: { lines: { "35a": "300" } }, schedule1A: {} },
  }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  paper.prepare.mockReset();
  paper.confirmation = "current SSA digest";
});

it("rechecks an equivalent saved workspace during preparation and holds a changed SSA confirmation", async () => {
  const workspace = createWorkspaceRecord("private-ssa-review");
  const state = ordinaryW2Interview(2025);
  const element = (record = workspace) => <PrivateSocialSecurityOnlyPaperCopy state={state} workspace={record} cacheWorkspaceId={workspace.id} />;
  const file = new Uint8Array([37, 80, 68, 70]);
  const packet = { form1040: file, schedule1A: file, benefitsWorksheet: file, ssaOriginal: file };
  const initial = Promise.withResolvers<typeof packet>();
  paper.prepare.mockReturnValueOnce(initial.promise).mockResolvedValue(packet);
  const fetchBlank = vi.fn(async () => new Response(file));
  vi.stubGlobal("fetch", fetchBlank);
  let next = 0;
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => "blob:ssa-review/" + next++);
    static revokeObjectURL = vi.fn();
  });
  const panel = await mountGuidedPanel(element());
  function checkbox(text: string) {
    const input = [...panel.container.querySelectorAll("label")]
      .find(label => label.textContent?.includes(text))?.querySelector("input");
    if (!input) throw new Error("Missing private SSA paper confirmation");
    return input;
  }
  const firstOriginal = () => checkbox("I confirm I have not filed");
  const withoutBank = () => checkbox("Request my full refund");
  const links = () => [...panel.container.querySelectorAll<HTMLAnchorElement>("a[download]")].map(link => link.download);
  const copy = "Prepare Form 1040 without bank details";

  try {
    expect(withoutBank().matches(":disabled")).toBe(true);
    expect(fetchBlank).not.toHaveBeenCalled();
    await act(async () => firstOriginal().click());
    await act(async () => withoutBank().click());
    await panel.click(copy);
    expect(paper.prepare).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      workspace,
      firstOriginalReview: { workspaceId: workspace.id, sourceConfirmation: paper.confirmation, firstOriginalConfirmed: true },
    }));
    const refreshed = structuredClone(workspace);
    await panel.render(element(refreshed));
    expect(links()).toEqual([]);
    await act(async () => initial.resolve(packet));
    expect(paper.prepare).toHaveBeenCalledTimes(2);
    expect(paper.prepare.mock.calls[1]?.[0].workspace).toBe(refreshed);
    expect(links()).toEqual(["2025-federal-form-1040.pdf", "2025-federal-schedule-1-a.pdf", "2025-ssa-1099-original.pdf",
      "2025-social-security-benefits-worksheet.pdf"]);
    expect(firstOriginal().checked).toBe(false);
    await panel.click(copy);
    expect(paper.prepare).toHaveBeenCalledTimes(2);

    const stale = Promise.withResolvers<typeof packet>();
    paper.prepare.mockReturnValueOnce(stale.promise);
    await act(async () => firstOriginal().click());
    await panel.click(copy);
    expect(paper.prepare).toHaveBeenCalledTimes(3);
    paper.confirmation = "changed SSA digest";
    await panel.render(element(structuredClone(refreshed)));
    await act(async () => stale.resolve(packet));
    expect(panel.container.querySelector('[role="alert"]')?.textContent).toContain("The saved return changed");
    expect(links()).toEqual([]);
    expect(withoutBank().matches(":disabled")).toBe(true);
    expect(paper.prepare).toHaveBeenCalledTimes(3);
  } finally {
    await panel.dispose();
  }
});
