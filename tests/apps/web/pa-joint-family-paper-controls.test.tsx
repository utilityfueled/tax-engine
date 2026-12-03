// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { PAJointFamilyPaperCopy } from "@/components/pa-joint-family-paper-copy";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { guidedPAMarriedNativeFixture } from "../../fixtures/guided-pa-married-native";
import { mountGuidedPanel } from "./guided-panel-dom";

const { prepare } = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/lib/saved-pa-joint-family-paper", () => ({ prepareSavedPAJointFamilyPaper: prepare }));

afterEach(() => {
  prepare.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function scenario(confirmed: boolean) {
  const { state, sources } = guidedPAMarriedNativeFixture("J");
  sources.sourceFactsConfirmed = confirmed;
  const workspace = createWorkspaceRecord("private-pa-joint-paper");
  workspace.returnSummary.targetTaxYear = 2025;
  const refundElection = { taxYear: 2025, refundAmount: "250", routingNumber: "021000021",
    accountNumber: "Fictional", accountType: "savings", confirmed: true } as const;
  return { state, workspace, refundElection, cacheWorkspaceId: workspace.id };
}

async function change(field: HTMLInputElement | HTMLSelectElement, value: string) {
  const select = field instanceof HTMLSelectElement;
  const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (!setter) throw new Error("Missing native form value setter.");
  await act(async () => {
    setter.call(field, value);
    field.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
  });
}

it("holds the Pennsylvania joint packet until both spouses' state facts are confirmed", async () => {
  const fetchBlank = vi.fn();
  vi.stubGlobal("fetch", fetchBlank);
  const panel = await mountGuidedPanel(<PAJointFamilyPaperCopy {...scenario(false)} />);
  try {
    expect(panel.container.textContent).toContain("Confirm both spouses’ Pennsylvania sources");
    expect(panel.container.querySelector("button")).toBeNull();
    expect(fetchBlank).not.toHaveBeenCalled();
  } finally {
    await panel.dispose();
  }
});

it("loads the complete joint paper packet and clears both downloads when the payment choice changes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12));
  const props = scenario(true);
  const templates = new Map(["f1040", "f1040s8", "f1040sei", "pa-40", "pa-schedule-sp"]
    .map((form, index) => [form, Uint8Array.of(index + 1)]));
  let scheduleUnavailable = true;
  const fetchBlank = vi.fn(async (url: string) => {
    const form = new URL(url, "http://localhost").searchParams.get("form") ?? "";
    const bytes = templates.get(form);
    if (!bytes) throw new Error("Unexpected rehearsal template.");
    if (form === "pa-schedule-sp" && scheduleUnavailable) return new Response(null, { status: 404 });
    return new Response(bytes);
  });
  prepare.mockResolvedValue({ stateAndFederal: Uint8Array.of(1, 2), originalW2: Uint8Array.of(3, 4), estimatedWorkingCredit: "205" });
  const create = vi.fn().mockReturnValueOnce("blob:joint-pa-packet").mockReturnValueOnce("blob:joint-pa-w2");
  const revoke = vi.fn();
  vi.stubGlobal("fetch", fetchBlank);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const panel = await mountGuidedPanel(<PAJointFamilyPaperCopy {...props} />);
  const phone = panel.container.querySelector<HTMLInputElement>("input[type=tel]");
  const suffix = panel.container.querySelector<HTMLInputElement>("input[type=checkbox]");
  const payment = panel.container.querySelector("select");
  const button = panel.container.querySelector("button");
  const download = (filename: string) => panel.container.querySelector<HTMLAnchorElement>(`a[download="${filename}"]`);

  try {
    if (!phone || !suffix || !payment || !button) throw new Error("Missing joint filing controls.");
    await act(async () => button.click());
    expect(fetchBlank).not.toHaveBeenCalled();
    await change(phone, "(412) 555-0100");
    await act(async () => suffix.click());
    expect(button.disabled).toBe(true);
    await change(payment, "mypath");
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    expect(panel.container.querySelector('[role="alert"]')?.textContent).toContain("The official 2025 blank is unavailable");
    expect(prepare).not.toHaveBeenCalled();
    expect(panel.container.querySelector("a[download]")).toBeNull();

    scheduleUnavailable = false;
    fetchBlank.mockClear();
    await act(async () => button.click());
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(fetchBlank.mock.calls).toEqual([...templates.keys()].map(form => [
      `/api/workspace/paper-rehearsal-blank?year=2025&form=${form}`, { cache: "no-store" },
    ]));
    expect(prepare).toHaveBeenCalledExactlyOnceWith({ ...props,
      template: Uint8Array.of(1), schedule8812Template: Uint8Array.of(2), scheduleEicTemplate: Uint8Array.of(3),
      pa40: Uint8Array.of(4), sp: Uint8Array.of(5), phone: "4125550100", observedThrough: "2026-12-03",
      bothNoSuffixConfirmed: true, separatePayment: "mypath",
    });
    expect(download("pa-joint-return-and-federal-copy-2025.pdf")?.href).toBe("blob:joint-pa-packet");
    expect(download("pa-w2-attachment-2025.pdf")?.href).toBe("blob:joint-pa-w2");
    expect(panel.container.textContent).toContain("The estimated credit is $205");
    expect(panel.container.querySelector('[role="alert"]')).toBeNull();

    await change(payment, "none");
    expect(panel.container.querySelector("a[download]")).toBeNull();
    expect(revoke.mock.calls).toEqual([["blob:joint-pa-packet"], ["blob:joint-pa-w2"]]);
  } finally {
    await panel.dispose();
  }
});
