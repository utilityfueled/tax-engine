// @vitest-environment jsdom
/** Spec: spec/federal/form-1040-v.yaml. */
import { Blob } from "node:buffer";
import { execFileSync } from "../../helpers/file-stdin-exec";
import { readFile } from "node:fs/promises";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { PrivateFederalPaperCopy } from "@/components/private-federal-paper-copy";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

function printedLines(pdf: Uint8Array, page: number) {
  const output = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", `
import io, json, sys
from pypdf import PdfReader
pdf = PdfReader(io.BytesIO(sys.stdin.buffer.read()))
print(json.dumps(pdf.pages[int(sys.argv[1]) - 1].extract_text().splitlines()))
`, String(page)], { input: pdf, encoding: "utf8" });
  return JSON.parse(output) as string[];
}

async function change(field: HTMLInputElement | HTMLSelectElement | null, value: string) {
  if (!field) throw new Error("The paper payment control is missing.");
  const select = field instanceof HTMLSelectElement;
  const prototype = select ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
  });
}

it("prints the chosen payment for a 2025 single W-2 balance and drops the stale voucher when payment changes", async () => {
  const state = ordinaryW2Interview(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(2025));
  const workspace = createWorkspaceRecord("paper-voucher");
  workspace.returnSummary.targetTaxYear = 2025;
  const blank1040 = await readFile("forms/blank/2025/f1040.pdf");
  const blankVoucher = await readFile("forms/blank/2025/f1040v.pdf");
  const fetchBlank = vi.fn(async (url: string) => {
    if (url === "/api/workspace/paper-rehearsal-blank?year=2025&form=f1040") return new Response(blank1040);
    if (url === "/api/workspace/paper-rehearsal-blank?year=2025&form=f1040v") return new Response(blankVoucher);
    throw new Error("Unexpected request from private payment rehearsal.");
  });
  const downloads = new Map<string, Blob>();
  let nextDownload = 0;
  const revoke = vi.fn((url: string) => { downloads.delete(url); });
  const create = vi.fn((file: Blob) => {
    const url = "blob:private-paper/" + nextDownload++;
    downloads.set(url, file);
    return url;
  });
  vi.stubGlobal("fetch", fetchBlank);
  vi.stubGlobal("Blob", Blob);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const panel = await mountGuidedPanel(<PrivateFederalPaperCopy state={state} workspace={workspace} cacheWorkspaceId={null} />);
  const link = (name: string) => panel.container.querySelector<HTMLAnchorElement>(`a[download="${name}"]`);
  const ready = async (condition: () => void) => vi.waitFor(async () => {
    await act(async () => { await vi.dynamicImportSettled(); });
    condition();
  }, { timeout: 3000 });
  async function printedFile(name: string) {
    await ready(() => expect(link(name)).not.toBeNull());
    const file = downloads.get(link(name)?.href ?? "");
    if (!file) throw new Error("The rendered paper download is missing.");
    return new Uint8Array(await file.arrayBuffer());
  }

  try {
    await panel.click("Prepare federal paper copies");
    const form1040 = await printedFile("form-1040-2025.pdf");
    expect(printedLines(form1040, 2)).toContain("75");
    expect(panel.container.textContent).toContain("Line 37 shows $75 due");
    await panel.expand("Mail a check or money order with Form 1040-V");
    await panel.click("Prepare payment voucher");
    expect(fetchBlank).toHaveBeenCalledTimes(1);

    const voucher = panel.container.querySelector("details");
    await change(voucher?.querySelector("select") ?? null, "check");
    const amount = voucher?.querySelector("input") ?? null;
    await change(amount, "75.01");
    await panel.click("Prepare payment voucher");
    await ready(() => expect(panel.container.querySelector('[role="alert"]')?.textContent).toContain("against Form 1040 line 37"));
    expect(link("form-1040-v-2025.pdf")).toBeNull();

    await change(amount, "25.49");
    await panel.click("Prepare payment voucher");
    const page = printedLines(await printedFile("form-1040-v-2025.pdf"), 1);
    expect(page.map(line => line.trim())).toEqual(expect.arrayContaining(["25.49", "Jordan A", "Example"]));
    const voucherUrl = link("form-1040-v-2025.pdf")?.href;
    await change(amount, "20");
    expect(link("form-1040-v-2025.pdf")).toBeNull();
    expect(link("form-1040-2025.pdf")).not.toBeNull();
    expect(revoke).toHaveBeenCalledWith(voucherUrl);
  } finally {
    await panel.dispose();
    vi.unstubAllGlobals();
  }
});
