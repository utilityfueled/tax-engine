/** Spec: spec/federal/ordinary-w2-paper-refund.yaml. Synthetic bank data only. */
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectGuidedFederalOrdinaryW2Attachment } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { prepareSavedOrdinaryW2PaperPacket, prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows, type PrintedItem } from "../../pdf/printed-page-text";

async function printedBankAccountMarks(bytes: Uint8Array, baseline: string): Promise<number[]> {
  const dir = await mkdtemp(join(tmpdir(), "ordinary-refund-marks-"));
  try {
    const file = join(dir, "return.pdf");
    await writeFile(file, bytes, { mode: 0o600, flag: "wx" });
    return JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c",
      `import json,sys
from pypdf import PdfReader
marks=[]
def visit(text,cm,tm,font,size):
    if "✔" in text and abs(cm[5]-float(sys.argv[1]))<0.02 and 375<cm[4]<445:
        marks.append(round(cm[4]))
PdfReader(sys.argv[2]).pages[1].extract_text(visitor_text=visit)
print(json.dumps(marks))`, baseline, file], { encoding: "utf8", timeout: 5_000, killSignal: "SIGKILL" }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function refundCase(year: 2025 | 2026, withheld = "2500.00") {
  const state = ordinaryW2Interview(year);
  const payroll = state.sectionData["income-w2"]?.entries[0];
  if (!payroll) throw new Error("Missing test W-2");
  payroll.federalWithheld = withheld;
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(year));
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  if (!reopened) throw new Error("Missing saved return");
  const workspace = createWorkspaceRecord("ordinary-refund");
  workspace.returnSummary.targetTaxYear = year;
  return { state: reopened, workspace, template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-02" };
}

function election(taxYear: 2025 | 2026) {
  return { taxYear, refundAmount: taxYear === 2025 ? "425" : "477", routingNumber: "021000021",
    accountNumber: "00a1-B234", accountType: "checking" as const, confirmed: true as const };
}

function cell(rows: PrintedItem[], x: number, y: number, width: number, height = 12) {
  return rows.filter(({ transform: [, , , , px, py] }) => px >= x && px < x + width && py >= y && py < y + height)
    .map(item => item.str).join("").replaceAll(/\s/gu, "");
}

it("prints both full refund amounts and one deposit instruction on the reopened annual Form 1040", async () => {
  for (const year of [2025, 2026] as const) {
    const input = await refundCase(year);
    for (const accountType of ["checking", "savings"] as const) {
      const refundElection = { ...election(year), accountType,
        ...(accountType === "savings" ? { accountNumber: "001a-5678901B3456" } : {}) };
      const packet = await prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundElection });
      expect(packet.lines).toMatchObject({ "1a": "35000", "16": year === 2025 ? "2075" : "2023",
        "25a": "2500", "34": refundElection.refundAmount, "35a": refundElection.refundAmount });
      expect(packet.authority.annualInstructions).toBe(year === 2025 ? "final" : "awaiting-final");
      expect((await PDFDocument.load(packet.form1040)).getForm().getFields()).toHaveLength(0);
      const [rows] = await printedRows(packet.form1040, [2]);
      const final = year === 2025;
      expect(cell(rows, 504, final ? 300 : 258, 72)).toBe(refundElection.refundAmount);
      expect(cell(rows, 504, final ? 288 : 246, 72)).toBe(refundElection.refundAmount);
      expect(cell(rows, 180, final ? 276 : 234, 130)).toBe(refundElection.routingNumber);
      expect(cell(rows, 180, final ? 265 : 223, 245)).toBe(refundElection.accountNumber);
      const checked = await printedBankAccountMarks(packet.form1040, final ? "278.001" : "236");
      expect(checked).toEqual([accountType === "checking" ? 377 : 435]);
      for (const [value, y] of [[refundElection.routingNumber, final ? 276 : 234], [refundElection.accountNumber, final ? 265 : 223]] as const) {
        const width = final ? 14.4 : (value === refundElection.routingNumber ? 127.6 / 9 : 242.8 / 17);
        const x = final ? 180 : 181;
        for (const [index, character] of [...value].entries()) {
          expect(cell(rows, x + width * index, y, width)).toBe(character);
        }
      }
      expect(cell(rows, 466, final ? 289 : 247, 10)).toBe("");
      expect(cell(rows, 411, final ? 252 : 210, 70)).toBe("");
      expect(cell(rows, 504, final ? 228 : 198, 72)).toBe("");
      expect(JSON.stringify(input.state)).not.toContain(refundElection.accountNumber);
      expect(JSON.stringify(packet.lines)).not.toContain(refundElection.routingNumber);
    }
  }
});

it("holds unconfirmed stale and invalid deposit elections before emitting private papers", async () => {
  const input = await refundCase(2025);
  const valid = election(2025);
  await expect(prepareSavedOrdinaryW2PaperSpecimen(input)).rejects.toThrow(/refund/i);
  for (const patch of [{ taxYear: 2026 }, { refundAmount: "424" }, { confirmed: false }, { accountType: "other" },
    { routingNumber: "130000004" }, { routingNumber: "021000020" }, { routingNumber: "02100002" },
    { accountNumber: "" }, { accountNumber: "---" }, { accountNumber: "a".repeat(18) }, { accountNumber: "12 00" }]) {
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundElection: { ...valid, ...patch } } as Parameters<typeof prepareSavedOrdinaryW2PaperSpecimen>[0]))
      .rejects.toThrow(/refund|deposit|routing|account/i);
  }
  for (const withheld of ["2075", "2000"]) {
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...await refundCase(2025, withheld), refundElection: valid })).rejects.toThrow(/refund|overpayment/i);
  }
});

it("retains the verified uploaded Copy B when a saved W-2 return requests a full refund", async () => {
  const input = await refundCase(2025);
  const documentId = "refund-copy-b";
  const original = await ordinaryW2CopyB(2025, { federalWithheld: "2500.00" });
  const file = new File([original], "employee-copy-b.pdf", { type: "application/pdf" });
  const { workspace, state } = input;
  workspace.documents = [{ id: documentId, name: file.name, size: file.size, uploadedAt: "2026-01-02", taxYear: 2025,
    kind: "w2", coverage: "supported", label: "W-2", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  try {
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
    const answers = { ...ordinaryW2PaperFacts(2025), sourceReference: "workspace-copy-b:" + documentId,
      copyBDelivery: "uploaded-original" as const, copyBDocumentId: documentId };
    state.federalOrdinaryPaperDraft = answers;
    const attachment = await inspectGuidedFederalOrdinaryW2Attachment(state, workspace, workspace.id, documentId);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, answers, attachment);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    if (!reopened) throw new Error("Missing saved upload");
    const request = { ...input, state: reopened, cacheWorkspaceId: workspace.id, refundElection: election(2025) };
    const packet = await prepareSavedOrdinaryW2PaperPacket(request);
    expect(packet.employeeCopyB).toEqual(original);
    expect(packet.lines["35a"]).toBe("425");
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
    await expect(prepareSavedOrdinaryW2PaperPacket(request)).rejects.toThrow(/restore/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

it("prints the full overpayment on line 36 with no refund or bank fields", async () => {
  for (const year of [2025, 2026] as const) {
    const input = await refundCase(year);
    const amount = year === 2025 ? "425" : "477";
    const creditElection = { taxYear: year, estimatedTaxYear: year + 1, amount, confirmed: true as const };
    const packet = await prepareSavedOrdinaryW2PaperSpecimen({ ...input, creditElection });
    expect(packet.lines["34"]).toBe(amount);
    expect(packet.lines["35a"]).toBeUndefined();
    expect(packet.lines["36"]).toBe(amount);
    const [rows] = await printedRows(packet.form1040, [2]);
    const line = rows.find(item => item.str.trim() === "36" && item.transform[4] > 340)!;
    expect(line).toBeDefined();
    expect(cell(rows, line.transform[4] + 17, line.transform[5] - 2, 97, 7)).toBe(amount);
    const final = year === 2025;
    expect(cell(rows, 504, final ? 288 : 246, 72)).toBe("");
    expect(cell(rows, 180, final ? 276 : 234, 130)).toBe("");
    expect(cell(rows, 180, final ? 265 : 223, 245)).toBe("");
    for (const change of [{ confirmed: false }, { amount: "1" }, { taxYear: year + 1 },
      { estimatedTaxYear: year + 2 }, { amount: "0" }, { accountNumber: "1234" }]) {
      const stale = { ...input, creditElection: { ...creditElection, ...change } } as typeof input & { creditElection: typeof creditElection };
      await expect(prepareSavedOrdinaryW2PaperSpecimen(stale)).rejects.toThrow(/overpayment|estimated tax/i);
    }
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, creditElection, refundElection: election(year) }))
      .rejects.toThrow(/refund|overpayment/i);
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...await refundCase(year, "0"), creditElection }))
      .rejects.toThrow();
  }
});

it("prints a partial estimated tax credit and deposits the exact remainder", async () => {
  for (const year of [2025, 2026] as const) {
    const input = await refundCase(year), final = year === 2025;
    const overpayment = final ? "425" : "477", deposited = final ? "325" : "377";
    const creditElection = { taxYear: year, estimatedTaxYear: year + 1, amount: "100", confirmed: true as const, refundRemainder: true as const };
    const refundElection = { ...election(year), refundAmount: deposited };
    const packet = await prepareSavedOrdinaryW2PaperSpecimen({ ...input, creditElection, refundElection });
    const [rows] = await printedRows(packet.form1040, [2]);
    expect(cell(rows, 504, final ? 300 : 258, 72)).toBe(overpayment);
    expect(cell(rows, 504, final ? 288 : 246, 72)).toBe(deposited);
    const line = rows.find(item => item.str.trim() === "36" && item.transform[4] > 340)!;
    expect(line).toBeDefined();
    expect(cell(rows, line.transform[4] + 17, line.transform[5] - 2, 97, 7)).toBe("100");
    expect(cell(rows, 180, final ? 265 : 223, 245)).toBe(refundElection.accountNumber);
    for (const amount of ["0", "99", "100.25", overpayment, "600"]) {
      await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, creditElection: { ...creditElection, amount }, refundElection })).rejects.toThrow();
    }
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, creditElection })).rejects.toThrow();
  }
});

it("prints the confirmed full refund with all bank fields blank", async () => {
  for (const taxYear of [2025, 2026] as const) {
    const input = await refundCase(taxYear);
    const refundAmount = election(taxYear).refundAmount;
    const refundWithoutBank = { taxYear, refundAmount, confirmed: true as const };
    const packet = await prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundWithoutBank });
    expect(packet.lines).toMatchObject({ "34": refundAmount, "35a": refundAmount });
    const [rows] = await printedRows(packet.form1040, [2]);
    const prior = taxYear === 2025;
    expect(cell(rows, 504, prior ? 300 : 258, 72)).toBe(refundAmount);
    expect(cell(rows, 504, prior ? 288 : 246, 72)).toBe(refundAmount);
    expect(cell(rows, 180, prior ? 276 : 234, 130)).toBe("");
    expect(cell(rows, 180, prior ? 265 : 223, 245)).toBe("");
    expect(cell(rows, 411, prior ? 252 : 210, 70)).toBe("");
    expect(cell(rows, 466, prior ? 289 : 247, 10)).toBe("");
    expect(await printedBankAccountMarks(packet.form1040, prior ? "278.001" : "236")).toEqual([]);
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundWithoutBank, refundElection: election(taxYear) })).rejects.toThrow(/refund/i);
    await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundWithoutBank, creditElection: {
      taxYear, estimatedTaxYear: taxYear + 1, amount: refundAmount, confirmed: true,
    } })).rejects.toThrow(/refund/i);
    for (const stale of [{ refundAmount: "1" }, { taxYear: taxYear === 2025 ? 2026 as const : 2025 as const }]) {
      await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundWithoutBank: { ...refundWithoutBank, ...stale } })).rejects.toThrow(/refund/i);
    }
  }
});
